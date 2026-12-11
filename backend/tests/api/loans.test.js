// Préstamos: lo prestado y lo que te prestaron, devoluciones, saldo de las
// cuentas (sin contar como gasto ni ingreso) y avisos de vencimiento.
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
const { addMonthsToDate, monthOf, today } = require('../../src/utils/dates');

function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

describeDb('Préstamos', () => {
  let app;
  let prisma;
  let token;
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  const api = {
    get: (p) => auth(request(app).get(p)),
    post: (p, b) => auth(request(app).post(p)).send(b),
    patch: (p, b) => auth(request(app).patch(p)).send(b),
    del: (p) => auth(request(app).delete(p)),
  };
  let bank;
  let usd;
  const now = today();
  const balance = async (id) => (await api.get('/api/accounts')).body.find((a) => a.id === id).balance;

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', {
      cwd: path.join(__dirname, '../..'),
      env: { ...process.env, DATABASE_URL: TEST_DB },
      stdio: 'ignore',
    });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
    const email = `loans-${run}@test.local`;
    await prisma.user.create({ data: { email, name: 'Loans', passwordHash: await bcrypt.hash('secreta', 4) } });
    token = (await request(app).post('/api/auth/login').send({ email, password: 'secreta' })).body.token;
    bank = (await api.post('/api/accounts', { name: 'Banco', currency: 'ARS', initialBalance: 500000 })).body;
    usd = (await api.post('/api/accounts', { name: 'Dólares', currency: 'USD', initialBalance: 1000 })).body;
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('prestar, cobrar en partes y saldar', async () => {
    const r = await api.post('/api/loans', { person: 'Juan', direction: 'lent', amount: 100000, currency: 'ARS', accountId: bank.id, date: now, dueDate: addDays(now, 3) });
    expect(r.status).toBe(201);
    const loan = r.body;
    expect(loan).toMatchObject({ person: 'Juan', direction: 'lent', lent: 100000, paid: 0, balance: 100000, settled: false, accountId: bank.id });
    expect(loan.entries).toHaveLength(1);
    expect(loan.entries[0]).toMatchObject({ kind: 'principal', accountName: 'Banco' });
    // Sale de la cuenta, pero no es un gasto.
    expect(await balance(bank.id)).toBe(400000);
    expect((await api.get('/api/summary')).body).toMatchObject({ income: 0, expense: 0 });
    const txs = (await api.get(`/api/transactions?month=${monthOf(now)}`)).body;
    const list = txs.items ?? txs;
    const tx = list.find((t) => t.loanId === loan.id);
    expect(tx).toMatchObject({ kind: 'expense', adjustment: true, description: 'Le prestaste a Juan' });

    // No se puede tocar desde Movimientos.
    expect((await api.patch(`/api/transactions/${tx.id}`, { amount: 1 })).status).toBe(400);
    expect((await api.del(`/api/transactions/${tx.id}`)).status).toBe(400);

    // Aviso de vencimiento.
    const reminders = (await api.get('/api/reminders')).body;
    expect(reminders.find((x) => x.type === 'loan')).toMatchObject({ title: 'Juan te tiene que devolver', detail: 'vence en 3 días', amounts: [{ currency: 'ARS', amount: 100000 }] });

    // Devuelve una parte a la cuenta.
    let l = (await api.post(`/api/loans/${loan.id}/entries`, { kind: 'payment', amount: 40000, accountId: bank.id, date: now })).body;
    expect(l).toMatchObject({ paid: 40000, balance: 60000, progress: 40, settled: false });
    expect(await balance(bank.id)).toBe(440000);
    // No puede devolver más de lo que falta.
    const over = await api.post(`/api/loans/${loan.id}/entries`, { kind: 'payment', amount: 60001, accountId: bank.id });
    expect(over.status).toBe(400);
    // Le presta un poco más (en efectivo, sin cuenta).
    l = (await api.post(`/api/loans/${loan.id}/entries`, { kind: 'principal', amount: 10000 })).body;
    expect(l).toMatchObject({ lent: 110000, balance: 70000 });
    expect(await balance(bank.id)).toBe(440000);
    // Devuelve el resto: queda saldado y sin aviso.
    l = (await api.post(`/api/loans/${loan.id}/entries`, { kind: 'payment', amount: 70000, accountId: bank.id })).body;
    expect(l).toMatchObject({ balance: 0, settled: true, progress: 100 });
    expect(await balance(bank.id)).toBe(510000);
    expect((await api.get('/api/reminders')).body.some((x) => x.type === 'loan')).toBe(false);

    // Borrar una devolución vuelve a abrir el saldo y la cuenta.
    const payment = l.entries.find((e) => e.kind === 'payment' && e.amount === 70000);
    l = (await api.del(`/api/loans/${loan.id}/entries/${payment.id}`)).body;
    expect(l).toMatchObject({ balance: 70000, settled: false });
    expect(await balance(bank.id)).toBe(440000);
    // Lo único prestado no se puede borrar suelto; y no se puede dejar lo devuelto por encima de lo prestado.
    const first = l.entries.find((e) => e.kind === 'principal' && e.amount === 100000);
    expect((await api.del(`/api/loans/${loan.id}/entries/${first.id}`)).status).toBe(400);

    // Cambiar el nombre cambia la descripción del movimiento de la cuenta.
    await api.patch(`/api/loans/${loan.id}`, { person: 'Juan Pérez' });
    const after = (await api.get(`/api/transactions?month=${monthOf(now)}`)).body;
    const renamed = (after.items ?? after).find((t) => t.loanId === loan.id && t.kind === 'expense');
    expect(renamed.description).toBe('Le prestaste a Juan Pérez');

    // Borrar el préstamo borra sus movimientos y la cuenta vuelve a como estaba.
    expect((await api.del(`/api/loans/${loan.id}`)).status).toBe(204);
    expect(await balance(bank.id)).toBe(500000);
  });

  test('me prestaron en dólares y voy devolviendo', async () => {
    // La cuenta tiene que ser de la misma moneda.
    expect((await api.post('/api/loans', { person: 'Ana', direction: 'borrowed', amount: 500, currency: 'USD', accountId: bank.id })).status).toBe(400);
    const loan = (await api.post('/api/loans', { person: 'Ana', direction: 'borrowed', amount: 500, currency: 'USD', accountId: usd.id, dueDate: addDays(now, -2) })).body;
    expect(await balance(usd.id)).toBe(1500);
    const reminders = (await api.get('/api/reminders')).body;
    expect(reminders.find((x) => x.type === 'loan')).toMatchObject({ title: 'Le tenés que devolver a Ana', level: 'danger', detail: 'venció hace 2 días' });
    await api.post(`/api/loans/${loan.id}/entries`, { kind: 'payment', amount: 200, accountId: usd.id, date: now });
    expect(await balance(usd.id)).toBe(1300);

    const { items, totals } = (await api.get('/api/loans')).body;
    expect(items[0]).toMatchObject({ person: 'Ana', overdue: true, balance: 300 });
    expect(totals).toEqual({ owedToMe: [], iOwe: [{ currency: 'USD', amount: 300 }] });

    // No cuenta como ingreso ni gasto en reportes.
    const ev = (await api.get('/api/reports/evolution')).body;
    expect(ev.current).toMatchObject({ income: 0, expense: 0 });
  });

  test('validaciones', async () => {
    expect((await api.post('/api/loans', { person: '', direction: 'lent', amount: 1, currency: 'ARS' })).status).toBe(400);
    expect((await api.post('/api/loans', { person: 'X', direction: 'otro', amount: 1, currency: 'ARS' })).status).toBe(400);
    expect((await api.post('/api/loans', { person: 'X', direction: 'lent', amount: -5, currency: 'ARS' })).status).toBe(400);
    expect((await api.get('/api/loans/nope')).status).toBe(404);
    expect((await api.post('/api/loans/nope/entries', { kind: 'payment', amount: 1 })).status).toBe(404);
    // Sin cuenta: solo lleva la cuenta de lo prestado.
    const l = (await api.post('/api/loans', { person: 'Caro', direction: 'lent', amount: 3000, currency: 'ARS', date: addMonthsToDate(now, -1) })).body;
    expect(l).toMatchObject({ balance: 3000, accountId: null });
    expect(l.entries[0].accountId).toBeNull();
    // En el inicio: lo que te deben, en moneda principal.
    expect((await api.get('/api/summary')).body.loans.owedToMe).toBe(3000);
  });
  test('tendencia del saldo de las cuentas (últimos 30 días)', async () => {
    const acc = (await api.post('/api/accounts', { name: 'Tendencia', currency: 'ARS', initialBalance: 1000 })).body;
    await api.post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 200, date: addDays(now, -5), description: 'x' });
    await api.post('/api/transactions', { kind: 'income', accountId: acc.id, amount: 50, date: now, description: 'y' });
    await api.post('/api/transactions', { kind: 'transfer', accountId: bank.id, toAccountId: acc.id, amount: 100, date: addDays(now, -2) });
    const t = (await api.get('/api/accounts/trend')).body;
    const { points, change } = t.items[acc.id];
    expect(points).toHaveLength(30);
    expect(t.to).toBe(now);
    expect(points[0]).toBe(1000);
    expect(points[24]).toBe(800); // hace 5 días
    expect(points[27]).toBe(900); // hace 2 días, con la transferencia
    expect(points.at(-1)).toBe(950);
    expect(change).toBe(-50);
  });

  test('filtro "Sin categoría": gastos e ingresos sin categoría, sin transferencias', async () => {
    const acc = (await api.post('/api/accounts', { name: 'Filtro', currency: 'ARS' })).body;
    await api.post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 10, date: now, description: 'sin cat' });
    await api.post('/api/transactions', { kind: 'transfer', accountId: bank.id, toAccountId: acc.id, amount: 5, date: now });
    const r = await api.get(`/api/transactions?accountId=${acc.id}&categoryId=none`);
    const items = r.body.items ?? r.body;
    expect(items.map((t) => t.description)).toEqual(['sin cat']);
  });
});
