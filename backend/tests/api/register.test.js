// Registro de cuentas nuevas en sus tres modos (abierto, con código, cerrado).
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

describeDb('Registro', () => {
  let app;
  let prisma;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = (n) => `reg-${n}-${run}@test.local`;
  const env = { ...process.env };

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'ignore' });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
  }, 120000);

  afterEach(() => {
    process.env.REGISTRATION = env.REGISTRATION;
    process.env.REGISTRATION_CODE = env.REGISTRATION_CODE;
    if (env.REGISTRATION === undefined) delete process.env.REGISTRATION;
    if (env.REGISTRATION_CODE === undefined) delete process.env.REGISTRATION_CODE;
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('abierto: crea la cuenta con categorías y entra', async () => {
    delete process.env.REGISTRATION;
    expect((await request(app).get('/api/auth/config')).body).toEqual({ registration: 'open' });
    const r = await request(app).post('/api/auth/register').send({ name: ' Ana ', email: `  ${email('ana').toUpperCase()} `.trim(), password: 'secreta1', baseCurrency: 'usd' });
    expect(r.status).toBe(201);
    expect(r.body.user).toMatchObject({ name: 'Ana', email: email('ana'), baseCurrency: 'USD', isAdmin: false });
    const cats = await request(app).get('/api/categories').set('Authorization', `Bearer ${r.body.token}`);
    expect(cats.body.length).toBeGreaterThan(10);
    // Entra con la contraseña elegida.
    expect((await request(app).post('/api/auth/login').send({ email: email('ana'), password: 'secreta1' })).status).toBe(200);
    // Mismo email: 409.
    expect((await request(app).post('/api/auth/register').send({ name: 'Otra', email: email('ana'), password: 'secreta1' })).status).toBe(409);
    // Contraseña corta o sin nombre: 400.
    expect((await request(app).post('/api/auth/register').send({ name: 'X', email: email('x'), password: '123' })).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send({ email: email('y'), password: 'secreta1' })).status).toBe(400);
  });

  test('con código de invitación', async () => {
    process.env.REGISTRATION = 'code';
    process.env.REGISTRATION_CODE = 'pepsi';
    expect((await request(app).get('/api/auth/config')).body.registration).toBe('code');
    expect((await request(app).post('/api/auth/register').send({ name: 'B', email: email('b'), password: 'secreta1' })).status).toBe(403);
    expect((await request(app).post('/api/auth/register').send({ name: 'B', email: email('b'), password: 'secreta1', code: 'otro' })).status).toBe(403);
    expect((await request(app).post('/api/auth/register').send({ name: 'B', email: email('b'), password: 'secreta1', code: 'pepsi' })).status).toBe(201);
    // Modo code sin código configurado = cerrado.
    delete process.env.REGISTRATION_CODE;
    expect((await request(app).get('/api/auth/config')).body.registration).toBe('closed');
  });

  test('cerrado', async () => {
    process.env.REGISTRATION = 'closed';
    expect((await request(app).get('/api/auth/config')).body.registration).toBe('closed');
    const r = await request(app).post('/api/auth/register').send({ name: 'C', email: email('c'), password: 'secreta1' });
    expect(r.status).toBe(403);
    expect(r.body.error).toContain('administrador');
  });

  test('límite de intentos', async () => {
    const rateLimit = require('../../src/middleware/rateLimit');
    const mw = rateLimit({ max: 2, windowMs: 60000 });
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const results = [];
    const res = { set() {}, status(c) { results.push(c); return { json() {} }; } };
    for (let i = 0; i < 3; i++) mw({ ip: '1.2.3.4' }, res, () => results.push('next'));
    process.env.NODE_ENV = prev;
    expect(results).toEqual(['next', 'next', 429]);
    expect((await request(app).get('/api/health')).body).toEqual({ ok: true });
  });
});
