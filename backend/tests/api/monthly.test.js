// "Tu mes": estadísticas y logros de un mes.
require('dotenv').config({ quiet: true });
const { execSync } = require('node:child_process');
const path = require('node:path');

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;
if (TEST_DB) {
  process.env.DATABASE_URL = TEST_DB;
  process.env.JWT_SECRET = 'test-secret';
  delete process.env.VAPID_PUBLIC_KEY;
}

const request = require('supertest');
const bcrypt = require('bcrypt');
const { addMonths, monthOf, today } = require('../../src/utils/dates');

describeDb('Tu mes', () => {
  let app;
  let prisma;
  let token;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  const get = (p) => auth(request(app).get(p));
  const post = (p, b) => auth(request(app).post(p)).send(b);
  // Un mes cerrado: dos meses atrás, y el anterior para comparar.
  const ym = addMonths(monthOf(today()), -2);
  const prev = addMonths(ym, -1);
  let cats;
  let bank;
  let card;
  const cat = (name) => cats.find((c) => c.name === name);

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'ignore' });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
    const { ensureDefaults } = require('../../src/services/categoryService');
    const email = `mes-${run}@test.local`;
    const u = await prisma.user.create({ data: { email, name: 'Mes', passwordHash: await bcrypt.hash('secreta', 4) } });
    await ensureDefaults(prisma, u.id);
    token = (await request(app).post('/api/auth/login').send({ email, password: 'secreta' })).body.token;
    cats = (await get('/api/categories')).body;
    bank = (await post('/api/accounts', { name: 'Banco', currency: 'ARS', initialBalance: 1000000 })).body;
    card = (await post('/api/cards', { name: 'Visa', closingDay: 25, dueDay: 5 })).body;

    const spend = (date, amount, description, category, extra = {}) =>
      post('/api/transactions', { kind: 'expense', accountId: bank.id, date, amount, currency: 'ARS', description, categoryId: cat(category).id, ...extra });
    await post('/api/transactions', { kind: 'income', accountId: bank.id, date: `${ym}-01`, amount: 100000, currency: 'ARS', description: 'Sueldo', categoryId: cat('Sueldo').id });
    await spend(`${ym}-02`, 10000, 'Coto', 'Supermercado');
    await spend(`${ym}-09`, 12000, 'coto ', 'Supermercado');
    await spend(`${ym}-10`, 30000, 'Alquiler', 'Alquiler');
    // Compra en 3 cuotas de 20.000: no es "el gasto más grande", cuenta como cuotas nuevas.
    const r = await post('/api/transactions', { kind: 'expense', cardId: card.id, date: `${ym}-03`, amount: 60000, currency: 'ARS', description: 'Tele', categoryId: cat('Hogar').id, installments: 3 });
    expect(r.status).toBe(201);
    await spend(`${prev}-05`, 80000, 'Alquiler', 'Alquiler');
    await post('/api/budgets', { categoryId: cat('Comida').id, amount: 50000 });
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('estadísticas del mes', async () => {
    const r = await get(`/api/reports/monthly?month=${ym}`);
    expect(r.status).toBe(200);
    const m = r.body;
    expect(m.hasData).toBe(true);
    expect(m.isCurrent).toBe(false);
    expect(m.income).toBe(100000);
    // 10.000 + 12.000 + 30.000 + primera cuota de 20.000 (la compra se hace en el mes).
    const firstInstallment = m.installments.count ? 20000 : 0;
    expect(m.expense).toBe(52000 + firstInstallment);
    expect(m.installments.count).toBe(1);
    expect(m.installments.total).toBe(60000);
    expect(m.biggest.description).toBe('Alquiler');
    expect(m.topPlace.description).toBe('Coto');
    expect(m.topPlace.count).toBe(2);
    expect(m.categories[0].name).toBe('Hogar');
    expect(m.previous.expense).toBe(80000);
    expect(m.vsPrev).toBeLessThan(0);
    expect(m.budgets).toEqual({ total: 1, ok: 1 });
    const has = (id) => m.achievements.find((a) => a.id === id).unlocked;
    expect(has('saver')).toBe(true);
    expect(has('green')).toBe(true);
    expect(has('calm')).toBe(true);
    expect(has('budget')).toBe(true);
    expect(has('noinst')).toBe(false);
    expect(has('free')).toBe(true);
    expect(has('steady')).toBe(false);
    expect(m.unlocked).toBe(m.achievements.filter((a) => a.unlocked).length);
  });

  test('mes vacío no da logros', async () => {
    const r = await get(`/api/reports/monthly?month=${addMonths(ym, -12)}`);
    expect(r.status).toBe(200);
    expect(r.body.hasData).toBe(false);
    expect(r.body.unlocked).toBe(0);
  });

  test('los primeros días del mes avisa los logros del anterior', async () => {
    const reminders = require('../../src/services/reminderService');
    const user = await prisma.user.findFirst({ where: { email: { contains: run } } });
    const next = addMonths(ym, 1);
    const early = await reminders.list(prisma, user.id, `${next}-03`);
    const item = early.find((i) => i.type === 'monthly');
    expect(item).toMatchObject({ id: `monthly:${ym}`, link: `/mi-mes?mes=${ym}`, dismissable: true });
    expect(item.detail).toMatch(/de 8/);
    const late = await reminders.list(prisma, user.id, `${next}-15`);
    expect(late.some((i) => i.type === 'monthly')).toBe(false);
    // "Está bien": no vuelve a aparecer.
    await reminders.dismiss(prisma, user.id, item.id);
    const again = await reminders.list(prisma, user.id, `${next}-04`);
    expect(again.some((i) => i.type === 'monthly')).toBe(false);
  });

  test('mes inválido', async () => {
    expect((await get('/api/reports/monthly?month=2026-13')).status).toBe(400);
  });
});
