// Lo que importa con cuentas abiertas a cualquiera: sesiones, borrar la cuenta,
// límites, validaciones y cargas que no se pueden duplicar.
require('dotenv').config({ quiet: true });
const { execSync } = require('node:child_process');
const path = require('node:path');

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;
if (TEST_DB) {
  process.env.DATABASE_URL = TEST_DB;
  process.env.JWT_SECRET = 'test-secret';
  process.env.IMPORT_AI_DAILY_LIMIT = '2';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.CORS_ORIGIN;
  delete process.env.REGISTRATION;
}

const request = require('supertest');
const { addMonthsToDate, today } = require('../../src/utils/dates');

describeDb('Seguridad y robustez', () => {
  let app;
  let prisma;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = (n) => `hard-${n}-${run}@test.local`;
  const register = async (n) => (await request(app).post('/api/auth/register').send({ name: n, email: email(n), password: 'secreta1' })).body;
  const as = (token) => ({
    get: (p) => request(app).get(p).set('Authorization', `Bearer ${token}`),
    post: (p, b) => request(app).post(p).set('Authorization', `Bearer ${token}`).send(b),
  });

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'ignore' });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('cambiar la contraseña cierra las otras sesiones', async () => {
    const { token: t1 } = await register('pass');
    const { token: t2 } = (await request(app).post('/api/auth/login').send({ email: email('pass'), password: 'secreta1' })).body;
    const r = await as(t1).post('/api/auth/me/password', { current: 'secreta1', password: 'nueva123' });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect((await as(t2).get('/api/auth/me')).status).toBe(401);
    expect((await as(t1).get('/api/auth/me')).status).toBe(401);
    expect((await as(r.body.token).get('/api/auth/me')).status).toBe(200);
  });

  test('el admin resetea una contraseña: se cierran las sesiones de ese usuario', async () => {
    const { token, user } = await register('reset');
    const admin = await prisma.user.create({ data: { email: email('admin'), name: 'A', passwordHash: 'x', isAdmin: true } });
    const adminToken = require('../../src/utils/jwt').signUserToken(admin);
    expect((await request(app).patch(`/api/users/${user.id}`).set('Authorization', `Bearer ${adminToken}`).send({ password: 'otra1234' })).status).toBe(200);
    expect((await as(token).get('/api/auth/me')).status).toBe(401);
  });

  test('borrar la propia cuenta con todos sus datos', async () => {
    const { token, user } = await register('borrar');
    const acc = (await as(token).post('/api/accounts', { name: 'B', currency: 'ARS' })).body;
    await as(token).post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 100 });
    expect((await as(token).post('/api/auth/me/delete', { password: 'mal' })).status).toBe(400);
    expect((await as(token).post('/api/auth/me/delete', { password: 'secreta1' })).status).toBe(204);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.transaction.count({ where: { userId: user.id } })).toBe(0);
    expect((await as(token).get('/api/auth/me')).status).toBe(401);
  });

  test('el administrador no puede borrar su cuenta', async () => {
    const admin = await prisma.user.create({
      data: { email: email('admin2'), name: 'A', passwordHash: await require('bcrypt').hash('secreta1', 4), isAdmin: true },
    });
    const t = require('../../src/utils/jwt').signUserToken(admin);
    const r = await as(t).post('/api/auth/me/delete', { password: 'secreta1' });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('administrador');
  });

  test('gastos fijos: dos pedidos a la vez no cargan dos veces', async () => {
    const { token, user } = await register('fijo');
    const acc = (await as(token).post('/api/accounts', { name: 'B', currency: 'ARS' })).body;
    // Un fijo automático con 3 meses atrasados, creado directo en la base.
    await prisma.recurring.create({
      data: {
        userId: user.id, description: 'Alquiler', amount: 1000, currency: 'ARS', accountId: acc.id,
        nextDate: new Date(`${addMonthsToDate(today(), -2)}T00:00:00Z`), anchorDay: Number(today().slice(8, 10)), autoCreate: true,
      },
    });
    const svc = require('../../src/services/recurringService');
    await Promise.all([svc.processDue(prisma, user.id), svc.processDue(prisma, user.id), as(token).get('/api/summary'), as(token).get('/api/reminders')]);
    expect(await prisma.transaction.count({ where: { userId: user.id, description: 'Alquiler' } })).toBe(3);

    // Manual: doble toque en "Cargar".
    const manual = (await as(token).post('/api/recurring', { description: 'Luz', amount: 500, accountId: acc.id, autoCreate: false, nextDate: today() })).body;
    const [a, b] = await Promise.all([as(token).post(`/api/recurring/${manual.id}/register`, {}), as(token).post(`/api/recurring/${manual.id}/register`, {})]);
    expect([a.status, b.status].sort()).toEqual([201, 409].sort((x, y) => x - y));
    expect(await prisma.transaction.count({ where: { userId: user.id, description: 'Luz' } })).toBe(1);
  });

  test('fechas imposibles y meses inválidos dan 400, no 500', async () => {
    const { token } = await register('fechas');
    const acc = (await as(token).post('/api/accounts', { name: 'B', currency: 'ARS' })).body;
    const r = await as(token).post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 1, date: '2026-02-31' });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('no es una fecha válida');
    const card = (await as(token).post('/api/cards', { name: 'V', closingDay: 25, dueDay: 5 })).body;
    expect((await as(token).get(`/api/cards/${card.id}/statements/2026-13`)).status).toBe(400);
    expect((await as(token).get(`/api/cards/${card.id}/statements/abc`)).status).toBe(400);
  });

  test('importar: si un renglón está mal no se carga nada', async () => {
    const { token } = await register('imp');
    const card = (await as(token).post('/api/cards', { name: 'V', closingDay: 25, dueDay: 5 })).body;
    const cats = (await as(token).get('/api/categories')).body;
    const sueldo = cats.find((c) => c.kind === 'income');
    const items = [
      { date: today(), description: 'Bien', amount: 10, currency: 'ARS', kind: 'expense' },
      { date: today(), description: 'Mal', amount: 10, currency: 'ARS', kind: 'expense', categoryId: sueldo.id },
    ];
    const r = await as(token).post('/api/import/commit', { cardId: card.id, statementMonth: today().slice(0, 7), items });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('Renglón 2');
    expect((await as(token).get(`/api/transactions?cardId=${card.id}`)).body).toHaveLength(0);
  });

  test('importar con IA: tope por usuario', async () => {
    const { token } = await register('ia');
    const card = (await as(token).post('/api/cards', { name: 'V', closingDay: 25, dueDay: 5 })).body;
    const body = { cardId: card.id, statementMonth: today().slice(0, 7), file: 'aGVsbG8=', mediaType: 'application/pdf' };
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await as(token).post('/api/import/preview', body)).status);
    // Sin clave de Anthropic da 400, pero igual cuenta para el tope.
    expect(codes).toEqual([400, 400, 429]);
    // Pegar texto no tiene tope.
    expect((await as(token).post('/api/import/preview', { cardId: card.id, statementMonth: today().slice(0, 7), text: '01/12/26 COTO 1.000,00' })).status).toBe(200);
  });

  test('importar: cuerpos grandes solo con sesión', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024);
    expect((await request(app).post('/api/import/preview').set('Content-Type', 'application/json').send(JSON.stringify({ text: big }))).status).toBe(401);
    expect((await request(app).post('/api/accounts').set('Content-Type', 'application/json').send(JSON.stringify({ text: big }))).status).toBe(413);
  });

  test('cabeceras de seguridad y sin CORS', async () => {
    const r = await request(app).get('/api/health').set('Origin', 'https://otro.com');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('CSV: textos que Excel tomaría como fórmula', async () => {
    const { token } = await register('csv');
    const acc = (await as(token).post('/api/accounts', { name: 'B', currency: 'ARS' })).body;
    await as(token).post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 1, description: '=HYPERLINK("x")' });
    const csv = (await as(token).get('/api/transactions/export.csv')).text;
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
