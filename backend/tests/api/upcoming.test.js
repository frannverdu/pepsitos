// Lo que viene de las tarjetas, el aviso de cierre y los emojis de las categorías.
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
const { fromDate, toDate, today } = require('../../src/utils/dates');

describeDb('Lo que viene y emojis', () => {
  let app;
  let prisma;
  let token;
  let userId;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  const get = (p) => auth(request(app).get(p));
  const post = (p, b) => auth(request(app).post(p)).send(b);
  const patch = (p, b) => auth(request(app).patch(p)).send(b);
  const now = today();
  const tomorrow = (() => { const d = toDate(now); d.setUTCDate(d.getUTCDate() + 1); return fromDate(d); })();
  let cats;
  let card;

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'ignore' });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
    const { ensureDefaults } = require('../../src/services/categoryService');
    const email = `viene-${run}@test.local`;
    const u = await prisma.user.create({ data: { email, name: 'Viene', passwordHash: await bcrypt.hash('secreta', 4) } });
    userId = u.id;
    await ensureDefaults(prisma, u.id);
    token = (await request(app).post('/api/auth/login').send({ email, password: 'secreta' })).body.token;
    cats = (await get('/api/categories')).body;
    // Cierra mañana, así el resumen abierto avisa.
    card = (await post('/api/cards', { name: 'Visa', closingDay: Number(tomorrow.slice(8, 10)), dueDay: 10 })).body;
    const r = await post('/api/transactions', { kind: 'expense', cardId: card.id, date: now, amount: 30000, currency: 'ARS', description: 'Heladera', installments: 3 });
    expect(r.status).toBe(201);
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('las categorías iniciales traen emoji y se puede cambiar', async () => {
    const comida = cats.find((c) => c.name === 'Comida' && !c.parentId);
    expect(comida.emoji).toBe('🍽️');
    expect(cats.find((c) => c.name === 'Supermercado').emoji).toBe('🛒');
    expect((await patch(`/api/categories/${comida.id}`, { emoji: '🍕' })).status).toBe(200);
    expect((await patch(`/api/categories/${comida.id}`, { emoji: '' })).body.emoji).toBeNull();
    const created = await post('/api/categories', { name: 'Plantas', kind: 'expense', emoji: '🌱' });
    expect(created.body.emoji).toBe('🌱');
    // Los movimientos traen el emoji (o el de la categoría de arriba).
    await post('/api/transactions', { kind: 'expense', cardId: card.id, date: now, amount: 100, currency: 'ARS', categoryId: cats.find((c) => c.name === 'Delivery').id });
    const txs = (await get(`/api/transactions?month=${now.slice(0, 7)}`)).body;
    const list = Array.isArray(txs) ? txs : txs.items;
    expect(list.find((t) => t.amount === 100).categoryEmoji).toBe('🛵');
  });

  test('lo que viene junta resúmenes y cuotas por mes de vencimiento', async () => {
    const r = await get('/api/cards/upcoming');
    expect(r.status).toBe(200);
    expect(r.body.months).toHaveLength(6);
    const withCard = r.body.months.filter((m) => m.cards.length);
    // Tres cuotas de 10.000 en tres meses distintos; la última termina la compra.
    const inst = withCard.reduce((s, m) => s + (m.installments.ARS ?? 0), 0);
    expect(inst).toBe(30000);
    expect(withCard.reduce((s, m) => s + m.ending, 0)).toBe(1);
    expect(r.body.next.name).toBe('Visa');
  });

  test('avisa el día antes del cierre lo que lleva el resumen', async () => {
    const reminders = require('../../src/services/reminderService');
    const items = await reminders.list(prisma, userId, now);
    const closing = items.find((i) => i.type === 'closing');
    expect(closing).toBeTruthy();
    expect(closing.title).toBe('Visa cierra mañana');
    expect(closing.amounts[0].amount).toBeGreaterThan(0);
    await reminders.dismiss(prisma, userId, closing.id);
    expect((await reminders.list(prisma, userId, now)).some((i) => i.type === 'closing')).toBe(false);
  });
});
