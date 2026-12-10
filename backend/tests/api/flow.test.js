// Prueba de punta a punta contra MySQL real, en la base de TEST_DATABASE_URL.
// Aplica las migraciones pendientes, crea usuarios de prueba propios y los borra
// al terminar (con todos sus datos). Sin esa variable la prueba se saltea.
require('dotenv').config({ quiet: true });
const { execSync } = require('node:child_process');
const path = require('node:path');

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;
if (TEST_DB) {
  process.env.DATABASE_URL = TEST_DB;
  process.env.JWT_SECRET = 'test-secret';
}

const request = require('supertest');
const bcrypt = require('bcrypt');
const { addMonths, statementMonthFor, today } = require('../../src/utils/dates');

describeDb('API contra MySQL', () => {
  let app;
  let prisma;
  let token;
  let other;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `yo-${run}@test.local`;
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  const api = {
    get: (p) => auth(request(app).get(p)),
    post: (p, b) => auth(request(app).post(p)).send(b),
    patch: (p, b) => auth(request(app).patch(p)).send(b),
    put: (p, b) => auth(request(app).put(p)).send(b),
    del: (p) => auth(request(app).delete(p)),
  };

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', {
      cwd: path.join(__dirname, '../..'),
      env: { ...process.env, DATABASE_URL: TEST_DB },
      stdio: 'ignore',
    });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
    const { ensureDefaults } = require('../../src/services/categoryService');
    const passwordHash = await bcrypt.hash('secreta', 4);
    const u = await prisma.user.create({ data: { email, name: 'Yo', passwordHash } });
    await ensureDefaults(prisma, u.id);
    other = await prisma.user.create({ data: { email: `otro-${run}@test.local`, name: 'Otro', passwordHash } });
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { in: [email, `otro-${run}@test.local`] } } });
    await prisma?.$disconnect();
  });

  test('login', async () => {
    expect((await request(app).get('/api/accounts')).status).toBe(401);
    const bad = await request(app).post('/api/auth/login').send({ email, password: 'mal' });
    expect(bad.status).toBe(401);
    const ok = await request(app).post('/api/auth/login').send({ email, password: 'secreta' });
    expect(ok.status).toBe(200);
    token = ok.body.token;
    expect((await api.get('/api/auth/me')).body.baseCurrency).toBe('ARS');
  });

  test('valida con mensajes en castellano', async () => {
    const r = await api.post('/api/accounts', { currency: 'ARS' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('El nombre es obligatorio');
    const c = await api.post('/api/cards', { name: 'X', closingDay: 40, dueDay: 5 });
    expect(c.body.error).toBe('El día de cierre tiene que ser como máximo 31');
  });

  test('flujo completo: cuotas, dólares en la tarjeta, pagos y resumen', async () => {
    const ars = (await api.post('/api/accounts', { name: 'Banco', currency: 'ARS', initialBalance: 100000 })).body;
    const usd = (await api.post('/api/accounts', { name: 'Ahorro', currency: 'usd', initialBalance: 500 })).body;
    expect(usd.currency).toBe('USD');

    const cats = (await api.get('/api/categories')).body;
    const sup = cats.find((c) => c.name === 'Supermercado');
    const subs = cats.find((c) => c.name === 'Suscripciones');
    const d = today();

    await api.post('/api/transactions', { kind: 'expense', accountId: ars.id, amount: 20000, categoryId: sup.id, date: d }).expect(201);

    const card = (await api.post('/api/cards', {
      name: 'Visa', currency: 'ARS', creditLimit: 1000000, closingDay: 25, dueDay: 5, payAccountId: ars.id,
    }).expect(201)).body;

    const parts = (await api.post('/api/transactions', {
      kind: 'expense', cardId: card.id, amount: 90000, installments: 3, description: 'Heladera', date: d,
    }).expect(201)).body;
    expect(parts.map((p) => p.amount)).toEqual([30000, 30000, 30000]);
    const first = statementMonthFor(card, d);
    expect(parts.map((p) => p.statementMonth)).toEqual([first, addMonths(first, 1), addMonths(first, 2)]);

    await api.post('/api/transactions', {
      kind: 'expense', cardId: card.id, amount: 10.99, currency: 'USD', categoryId: subs.id, description: 'Spotify', date: d,
    }).expect(201);

    const list = (await api.get(`/api/cards/${card.id}/statements`)).body;
    expect(list.find((s) => s.month === first).status).toBe('open');
    expect(list.find((s) => s.month === addMonths(first, 1)).status).toBe('future');

    let st = (await api.get(`/api/cards/${card.id}/statements/${first}`)).body;
    expect(st.items).toHaveLength(2);
    expect(st.totals.ARS.balance).toBe(30000);
    expect(st.totals.USD.balance).toBe(10.99);

    // Pesos desde el banco; dólares desde la cuenta en dólares.
    await api.post('/api/transactions', { kind: 'card_payment', accountId: ars.id, cardId: card.id, statementMonth: first, amount: 30000, date: d }).expect(201);
    await api.post('/api/transactions', { kind: 'card_payment', accountId: usd.id, cardId: card.id, statementMonth: first, amount: 10.99, toCurrency: 'USD', date: d }).expect(201);
    st = (await api.get(`/api/cards/${card.id}/statements/${first}`)).body;
    expect(st.totals.ARS.balance).toBe(0);
    expect(st.totals.USD.balance).toBe(0);

    let accounts = (await api.get('/api/accounts')).body;
    expect(accounts.find((a) => a.id === ars.id).balance).toBe(100000 - 20000 - 30000);
    expect(accounts.find((a) => a.id === usd.id).balance).toBe(489.01);

    expect((await api.get(`/api/cards/${card.id}`)).body.used).toBe(60000);

    // Compra de 100 USD con 120.000 ARS.
    await api.post('/api/transactions', { kind: 'transfer', accountId: ars.id, toAccountId: usd.id, amount: 120000, toAmount: 100, date: d }).expect(201);
    accounts = (await api.get('/api/accounts')).body;
    expect(accounts.find((a) => a.id === usd.id).balance).toBe(589.01);

    let sum = (await api.get('/api/summary')).body;
    expect(sum.missingRates).toEqual(['USD']);
    await api.post('/api/rates', { currency: 'USD', date: d, rate: 1200 }).expect(201);
    sum = (await api.get('/api/summary')).body;
    expect(sum.missingRates).toEqual([]);
    expect(sum.byCategory.find((c) => c.name === 'Suscripciones').total).toBe(13188);

    // Editar la descripción de todas las cuotas y después borrarlas juntas.
    await api.patch(`/api/transactions/${parts[2].id}?scope=group`, { description: 'Heladera Samsung' }).expect(200);
    const renamed = (await api.get(`/api/transactions?cardId=${card.id}&q=Samsung`)).body;
    expect(renamed).toHaveLength(3);
    await api.del(`/api/transactions/${parts[1].id}?scope=group`).expect(204);
    expect((await api.get(`/api/cards/${card.id}`)).body.used).toBe(-30000);

    const csv = await api.get('/api/transactions/export.csv').expect(200);
    expect(csv.text).toContain('Spotify');
  });

  test('las fechas reales del resumen reacomodan las compras', async () => {
    const card = (await api.post('/api/cards', { name: 'Master', closingDay: 25, dueDay: 5 })).body;
    const [t] = (await api.post('/api/transactions', { kind: 'expense', cardId: card.id, amount: 10, date: '2026-03-22' })).body;
    expect(t.statementMonth).toBe('2026-03');
    await api.put(`/api/cards/${card.id}/statements/2026-03`, { closingDate: '2026-03-20', dueDate: '2026-04-01' }).expect(200);
    const st = (await api.get(`/api/cards/${card.id}/statements/2026-04`)).body;
    expect(st.items.map((i) => i.id)).toEqual([t.id]);
    // Sin fechas vuelve a las habituales.
    await api.put(`/api/cards/${card.id}/statements/2026-03`, {}).expect(200);
    expect((await api.get(`/api/cards/${card.id}/statements/2026-03`)).body.items).toHaveLength(1);
  });

  test('no se ven ni se tocan datos de otro usuario', async () => {
    const foreign = await prisma.account.create({ data: { userId: other.id, name: 'Ajena', currency: 'ARS' } });
    expect((await api.get(`/api/accounts/${foreign.id}`)).status).toBe(404);
    expect((await api.del(`/api/accounts/${foreign.id}`)).status).toBe(404);
    const r = await api.post('/api/transactions', { kind: 'expense', accountId: foreign.id, amount: 1 });
    expect(r.status).toBe(404);
  });
});
