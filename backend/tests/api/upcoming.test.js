// Lo que viene de las tarjetas, el aviso de cierre, los emojis de las categorías
// y los gastos en dólares pagados en pesos.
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

  test('gasto en dólares pagado en pesos, con cuenta y con tarjeta en cuotas', async () => {
    const bank = (await post('/api/accounts', { name: 'Pesos', currency: 'ARS', initialBalance: 100000 })).body;
    const r = await post('/api/transactions', { kind: 'expense', accountId: bank.id, date: now, amount: 12000, originalAmount: 10, originalCurrency: 'USD', description: 'Spotify' });
    expect(r.status).toBe(201);
    expect(r.body[0]).toMatchObject({ amount: 12000, currency: 'ARS', originalAmount: 10, originalCurrency: 'USD' });
    // Se descuenta en pesos.
    const acc = (await get('/api/accounts')).body.find((a) => a.id === bank.id);
    expect(acc.balance).toBe(88000);
    // Misma moneda: no tiene sentido.
    expect((await post('/api/transactions', { kind: 'expense', accountId: bank.id, amount: 1, originalAmount: 1, originalCurrency: 'ARS' })).status).toBe(400);
    // Falta el precio.
    expect((await post('/api/transactions', { kind: 'expense', accountId: bank.id, amount: 1, originalCurrency: 'USD' })).status).toBe(400);

    // Tarjeta: US$ 300 en 3 cuotas cobradas en pesos.
    const c = await post('/api/transactions', { kind: 'expense', cardId: card.id, date: now, amount: 360000, currency: 'ARS', originalAmount: 300, originalCurrency: 'USD', installments: 3, description: 'Pasaje' });
    expect(c.status).toBe(201);
    expect(c.body).toHaveLength(3);
    for (const t of c.body) expect(t).toMatchObject({ amount: 120000, currency: 'ARS', originalAmount: 100, originalCurrency: 'USD' });

    // Se puede corregir lo cobrado y el precio.
    const e = await patch(`/api/transactions/${r.body[0].id}`, { amount: 12500, originalAmount: 10.5 });
    expect(e.status).toBe(200);
    expect(e.body).toMatchObject({ amount: 12500, originalAmount: 10.5 });
  });

  test('progreso para la guía de inicio', async () => {
    const r = await get('/api/auth/me/progress');
    expect(r.status).toBe(200);
    expect(r.body.cards).toBe(1);
    expect(r.body.transactions).toBeGreaterThan(0);
    expect(r.body).toHaveProperty('budgets');
    expect(r.body).toHaveProperty('recurrings');
  });

  test('categoría automática y cuánto subió', async () => {
    const acc = (await post('/api/accounts', { name: 'Súper', currency: 'ARS', initialBalance: 0 })).body;
    // Sin historial: comercio conocido.
    let g = await get('/api/transactions/guess?q=Uber al centro&kind=expense');
    expect(g.status).toBe(200);
    expect(g.body).toMatchObject({ source: 'keyword', price: null });
    expect(cats.find((c) => c.id === g.body.categoryId)).toBeTruthy();
    // Con historial manda lo que cargó el usuario (aunque el comercio sea otro rubro).
    const hogar = cats.find((c) => c.name === 'Hogar');
    const shift = (n) => { const d = toDate(now); d.setUTCMonth(d.getUTCMonth() - n); return fromDate(d); };
    for (const [m, amount] of [[6, 1000], [3, 1100], [0, 1250]]) {
      expect((await post('/api/transactions', { kind: 'expense', accountId: acc.id, date: shift(m), amount, description: 'Coto', categoryId: hogar.id })).status).toBe(201);
    }
    g = await get('/api/transactions/guess?q=coto&kind=expense');
    expect(g.body).toMatchObject({ categoryId: hogar.id, source: 'history' });
    expect(g.body.price.last).toMatchObject({ amount: 1250, currency: 'ARS' });
    expect(g.body.price.compare).toMatchObject({ months: 6, pct: 25, then: { amount: 1000 } });
    // Nada parecido: null.
    expect((await get('/api/transactions/guess?q=zzzz&kind=expense')).body).toBeNull();

    const p = await get('/api/reports/prices');
    expect(p.status).toBe(200);
    const coto = p.body.find((x) => x.description === 'Coto');
    expect(coto).toMatchObject({ pct: 25, currency: 'ARS', count: 3 });
    expect(coto.series.length).toBe(3);
    // Las cuotas no son un precio.
    expect(p.body.find((x) => x.description === 'Heladera')).toBeUndefined();
  });

  test('seguro del vehículo: datos, gasto fijo, aviso de vencimiento', async () => {
    const bank = (await post('/api/accounts', { name: 'Para seguro', currency: 'ARS', initialBalance: 0 })).body;
    const soon = (() => { const d = toDate(now); d.setUTCDate(d.getUTCDate() + 10); return fromDate(d); })();
    // Cuenta en otra moneda que la cuota: no se guarda nada.
    const usd = (await post('/api/accounts', { name: 'USD seguro', currency: 'USD', initialBalance: 0 })).body;
    const bad = await post('/api/assets', { name: 'Moto', type: 'vehicle', value: 1, insuranceAmount: 10, insuranceCurrency: 'ARS', insuranceRecurring: { accountId: usd.id } });
    expect(bad.status).toBe(400);
    expect((await get('/api/assets')).body.find((a) => a.name === 'Moto')).toBeUndefined();
    // Otro tipo de bien no lleva seguro.
    expect((await post('/api/assets', { name: 'FCI', type: 'fci', value: 10, insuranceCompany: 'X' })).status).toBe(400);
    const r = await post('/api/assets', {
      name: 'Gol Trend', type: 'vehicle', currency: 'USD', value: 8000,
      insuranceCompany: 'La Caja', insuranceCoverage: 'Todo riesgo', insurancePolicy: '123',
      insuranceAmount: 45000, insuranceCurrency: 'ARS', insuredValue: 6000, insuranceExpiry: soon,
      insuranceRecurring: { accountId: bank.id },
    });
    expect(r.status).toBe(201);
    // La suma asegurada está en otra moneda que el valor: no se compara.
    expect(r.body.insurance).toMatchObject({ company: 'La Caja', amount: 45000, currency: 'ARS', expiry: soon, gapPct: null });
    expect(r.body.insurance.recurring).toMatchObject({ accountId: bank.id, amount: 45000, currency: 'ARS' });
    // El primer pago es el mes que viene, no hoy, y va a "Seguro del auto".
    expect(r.body.insurance.recurring.nextDate > now).toBe(true);
    const recOf = async (id) => (await get('/api/recurring')).body.find((x) => x.id === id);
    const rec = await recOf(r.body.insurance.recurringId);
    expect(rec.description).toBe('Seguro Gol Trend');
    expect(rec.categoryName).toBe('Seguro del auto');

    // Suba de la cuota: el gasto fijo la sigue. Suma asegurada en la misma moneda: se compara.
    const u = await patch(`/api/assets/${r.body.id}`, { insuranceAmount: 52000, insuranceCurrency: 'USD', insuredValue: 6000 });
    expect(u.status).toBe(200);
    expect(u.body.insurance.gapPct).toBe(25);
    expect((await recOf(r.body.insurance.recurringId)).amount).toBe(52000);

    // Aviso de vencimiento de la póliza.
    const rem = (await get('/api/reminders')).body;
    expect(rem.find((x) => x.type === 'insurance')).toMatchObject({ title: 'Seguro de Gol Trend', link: '/patrimonio' });

    // Sacar el gasto fijo.
    const off = await patch(`/api/assets/${r.body.id}`, { insuranceRecurring: null });
    expect(off.body.insurance.recurringId).toBeNull();
    expect(await recOf(r.body.insurance.recurringId)).toBeUndefined();
  });
});
