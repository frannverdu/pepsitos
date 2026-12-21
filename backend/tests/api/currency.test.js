// Doble moneda de punta a punta: saldos de cuentas en pesos y dólares, gastos en
// dólares pagados en pesos, tarjetas con consumos en las dos monedas, pagos de
// resumen cruzados, transferencias y gastos fijos. El dólar MEP se simula a $1000.
require('dotenv').config({ quiet: true });
const { execSync } = require('node:child_process');
const path = require('node:path');

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;
if (TEST_DB) {
  process.env.DATABASE_URL = TEST_DB;
  process.env.JWT_SECRET = 'test-secret';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.REGISTRATION;
}

const request = require('supertest');
const { monthOf, today } = require('../../src/utils/dates');

describeDb('Pesos y dólares', () => {
  let app;
  let prisma;
  let mepService;
  let token;
  const realFetch = global.fetch;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const api = {
    get: (p) => request(app).get(p).set('Authorization', `Bearer ${token}`),
    post: (p, b) => request(app).post(p).set('Authorization', `Bearer ${token}`).send(b),
    patch: (p, b) => request(app).patch(p).set('Authorization', `Bearer ${token}`).send(b),
  };
  const balance = async (id) => (await api.get('/api/accounts')).body.find((a) => a.id === id).balance;
  let ars;
  let usd;
  let card;

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'ignore' });
    process.env.MEP_URL = 'https://mep.test/actual';
    process.env.MEP_HISTORY_URL = 'https://mep.test/historia';
    global.fetch = async (url) => ({
      ok: true,
      json: async () => (String(url).includes('historia')
        ? [{ casa: 'bolsa', compra: 990, venta: 1000, fecha: '2020-01-01' }]
        : { casa: 'bolsa', compra: 990, venta: 1000, fechaActualizacion: '2026-01-01T12:00:00.000Z' }),
    });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
    mepService = require('../../src/services/mepService');
    mepService.reset();
    token = (await request(app).post('/api/auth/register').send({ name: 'Doble', email: `doble-${run}@test.local`, password: 'secreta1' })).body.token;
    ars = (await api.post('/api/accounts', { name: 'Banco', currency: 'ARS', initialBalance: 100000 })).body;
    usd = (await api.post('/api/accounts', { name: 'Dólares', currency: 'USD', initialBalance: 1000 })).body;
    card = (await api.post('/api/cards', { name: 'Visa', currency: 'ARS', closingDay: 25, dueDay: 5 })).body;
  }, 120000);

  afterAll(async () => {
    global.fetch = realFetch;
    delete process.env.MEP_URL;
    delete process.env.MEP_HISTORY_URL;
    mepService?.reset();
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('saldo inicial: cada cuenta en su moneda y el total en pesos al MEP', async () => {
    expect(await balance(ars.id)).toBe(100000);
    expect(await balance(usd.id)).toBe(1000);
    const s = (await api.get('/api/summary')).body;
    expect(s.missingRates).toEqual([]);
    expect(s.assets).toBe(1100000);
    expect(s.netWorth).toBe(1100000);
  });

  test('gasto en dólares pagado desde la cuenta en pesos: descuenta los pesos cobrados', async () => {
    const [t] = (await api.post('/api/transactions', {
      kind: 'expense', accountId: ars.id, amount: 10500, originalAmount: 10, originalCurrency: 'USD', description: 'Netflix',
    })).body;
    expect(t).toMatchObject({ currency: 'ARS', amount: 10500, originalAmount: 10, originalCurrency: 'USD' });
    expect(await balance(ars.id)).toBe(89500);
    expect(await balance(usd.id)).toBe(1000);
    // Cuenta como gasto lo que salió en pesos.
    expect((await api.get('/api/summary')).body.expense).toBe(10500);
  });

  test('gasto desde la cuenta en dólares: descuenta dólares y en el resumen va al MEP', async () => {
    await api.post('/api/transactions', { kind: 'expense', accountId: usd.id, amount: 50, description: 'Amazon' });
    expect(await balance(usd.id)).toBe(950);
    const s = (await api.get('/api/summary')).body;
    expect(s.expense).toBe(10500 + 50000);
    expect(s.assets).toBe(89500 + 950000);
  });

  test('tarjeta con consumos en pesos y en dólares: no toca el saldo, la deuda va aparte', async () => {
    await api.post('/api/transactions', { kind: 'expense', cardId: card.id, amount: 20, currency: 'USD', description: 'Spotify' });
    await api.post('/api/transactions', { kind: 'expense', cardId: card.id, amount: 30000, description: 'Super' });
    // Un consumo de US$ 5 que costó $ 5.200: como gasto cuentan los pesos, pero a la tarjeta se le deben los dólares.
    await api.post('/api/transactions', {
      kind: 'expense', cardId: card.id, amount: 5200, currency: 'ARS', originalAmount: 5, originalCurrency: 'USD', description: 'App',
    });
    expect(await balance(ars.id)).toBe(89500);
    const s = (await api.get('/api/summary')).body;
    expect(s.cardDebt).toBe(20 * 1000 + 30000 + 5 * 1000);
    expect(s.assets).toBe(89500 + 950000);
    expect(s.expense).toBe(10500 + 50000 + 20000 + 30000 + 5200);
    const c = (await api.get(`/api/cards/${card.id}/statements`)).body;
    const st = c.find((x) => x.totals?.USD || x.totals?.ARS);
    expect(st.totals.USD.balance).toBe(25);
    expect(st.totals.ARS.balance).toBe(30000);
  });

  test('pagar la parte en dólares del resumen con pesos: salen pesos y baja la deuda en dólares', async () => {
    const st = (await api.get(`/api/cards/${card.id}/statements`)).body.find((x) => x.totals?.USD);
    await api.post('/api/transactions', {
      kind: 'card_payment', accountId: ars.id, cardId: card.id, amount: 21000, toAmount: 20, toCurrency: 'USD', statementMonth: st.month,
    });
    expect(await balance(ars.id)).toBe(89500 - 21000);
    const after = (await api.get(`/api/cards/${card.id}/statements`)).body.find((x) => x.month === st.month);
    expect(after.totals.USD.balance).toBe(5);
    expect(after.totals.ARS.balance).toBe(30000);
    const s = (await api.get('/api/summary')).body;
    expect(s.cardDebt).toBe(30000 + 5 * 1000);
    // El pago no es un gasto nuevo (el gasto ya se contó al consumir).
    expect(s.expense).toBe(10500 + 50000 + 20000 + 30000 + 5200);
  });

  test('pagar la parte en dólares con la cuenta en dólares', async () => {
    await api.post('/api/transactions', { kind: 'expense', cardId: card.id, amount: 7, currency: 'USD', description: 'iCloud' });
    const st = (await api.get(`/api/cards/${card.id}/statements`)).body.find((x) => x.totals?.USD?.balance > 0);
    await api.post('/api/transactions', { kind: 'card_payment', accountId: usd.id, cardId: card.id, amount: 7, toCurrency: 'USD', statementMonth: st.month });
    expect(await balance(usd.id)).toBe(943);
    expect((await api.get('/api/summary')).body.cardDebt).toBe(30000 + 5 * 1000);
  });

  test('transferencia de pesos a dólares (compra de dólares)', async () => {
    await api.post('/api/transactions', { kind: 'transfer', accountId: ars.id, toAccountId: usd.id, amount: 50000, toAmount: 48 });
    expect(await balance(ars.id)).toBe(68500 - 50000);
    expect(await balance(usd.id)).toBe(991);
    // Una transferencia no es gasto ni ingreso.
    expect((await api.get('/api/summary')).body.expense).toBe(10500 + 50000 + 20000 + 30000 + 5200 + 7000);
  });

  test('ingreso en dólares cobrado en la cuenta en pesos', async () => {
    const [t] = (await api.post('/api/transactions', {
      kind: 'income', accountId: ars.id, amount: 99000, originalAmount: 100, originalCurrency: 'USD', description: 'Freelance',
    })).body;
    expect(t.currency).toBe('ARS');
    expect(await balance(ars.id)).toBe(18500 + 99000);
    const s = (await api.get('/api/summary')).body;
    expect(s.income).toBe(99000);
    // Desglose de ingresos con la misma forma que el de gastos.
    expect(s.incomeByCategory.reduce((sum, c) => sum + c.total, 0)).toBe(99000);
    expect(s.incomeByCategory[0].children.length).toBeGreaterThan(0);
  });

  test('editar el precio de un gasto en dólares no rompe el saldo', async () => {
    const [t] = (await api.post('/api/transactions', {
      kind: 'expense', accountId: ars.id, amount: 2000, originalAmount: 2, originalCurrency: 'USD', description: 'Google',
    })).body;
    expect(await balance(ars.id)).toBe(117500 - 2000);
    await api.patch(`/api/transactions/${t.id}`, { amount: 2100, originalAmount: 2 });
    expect(await balance(ars.id)).toBe(117500 - 2100);
  });

  test('gasto fijo en dólares desde la cuenta en pesos: descuenta pesos al MEP', async () => {
    const before = await balance(ars.id);
    const r = (await api.post('/api/recurring', { description: 'YouTube', amount: 3, currency: 'USD', accountId: ars.id, nextDate: today() })).body;
    expect(r.chargeCurrency).toBe('ARS');
    expect(await balance(ars.id)).toBe(before - 3000);
    // Y en tarjeta, queda en dólares en el resumen.
    const debt = (await api.get('/api/summary')).body.cardDebt;
    await api.post('/api/recurring', { description: 'ChatGPT', amount: 20, currency: 'USD', cardId: card.id, nextDate: today() });
    expect((await api.get('/api/summary')).body.cardDebt).toBe(debt + 20000);
  });

  test('una devolución en la tarjeta baja el gasto, no es ingreso', async () => {
    const before = (await api.get('/api/summary')).body;
    await api.post('/api/transactions', { kind: 'income', cardId: card.id, amount: 5000, description: 'Devolución' });
    const after = (await api.get('/api/summary')).body;
    expect(after.income).toBe(before.income);
    expect(after.expense).toBe(before.expense - 5000);
    expect(after.cardDebt).toBe(before.cardDebt - 5000);
  });

  test('reportes: ingresos por categoría', async () => {
    const r = (await api.get('/api/reports/evolution?months=3')).body;
    const total = r.incomeCategories.reduce((s, c) => s + c.current, 0);
    expect(total).toBe(r.current.income);
    expect(r.incomeCategories[0]).toMatchObject({ name: 'Sin categoría', current: 99000 });
  });

  test('presupuesto y reportes suman pesos y dólares al MEP', async () => {
    const rep = (await api.get('/api/reports/evolution?months=3')).body;
    const cur = rep.series.find((x) => x.month === monthOf(today()));
    const s = (await api.get('/api/summary')).body;
    expect(cur.expense).toBe(s.expense);
  });
});
