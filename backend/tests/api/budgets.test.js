// Presupuestos, gastos para revisar (cobros duplicados, aumentos, categorías y
// gastos fuera de lo normal) y datos de la carga rápida.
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
const { addMonths, addMonthsToDate, monthOf, today } = require('../../src/utils/dates');

describeDb('Presupuestos y gastos para revisar', () => {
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
  let cats;
  let bank;
  let card;
  const cat = (name) => cats.find((c) => c.name === name);
  const now = today();
  const month = monthOf(now);
  const spend = (data) => api.post('/api/transactions', { kind: 'expense', accountId: bank.id, ...data });

  beforeAll(async () => {
    execSync('npx prisma migrate deploy', {
      cwd: path.join(__dirname, '../..'),
      env: { ...process.env, DATABASE_URL: TEST_DB },
      stdio: 'ignore',
    });
    app = require('../../src/app');
    prisma = require('../../src/utils/prisma');
    const { ensureDefaults } = require('../../src/services/categoryService');
    const email = `presu-${run}@test.local`;
    const u = await prisma.user.create({ data: { email, name: 'Presu', passwordHash: await bcrypt.hash('secreta', 4) } });
    await ensureDefaults(prisma, u.id);
    token = (await request(app).post('/api/auth/login').send({ email, password: 'secreta' })).body.token;
    cats = (await api.get('/api/categories')).body;
    bank = (await api.post('/api/accounts', { name: 'Banco', currency: 'ARS', initialBalance: 5000000 })).body;
    card = (await api.post('/api/cards', { name: 'Visa', closingDay: 25, dueDay: 5, creditLimit: 1000000 })).body;
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('presupuestos: lo gastado incluye subcategorías, avisa y se puede descartar', async () => {
    const comida = cat('Comida');
    const b = await api.post('/api/budgets', { categoryId: comida.id, amount: 10000 });
    expect(b.status).toBe(201);
    expect((await api.post('/api/budgets', { categoryId: comida.id, amount: 5 })).status).toBe(409);
    expect((await api.post('/api/budgets', { categoryId: cat('Freelance').id, amount: 5 })).status).toBe(400);
    expect((await api.post('/api/budgets', { amount: 0 })).status).toBe(400);

    // Total de gastos: uno solo.
    expect((await api.post('/api/budgets', { amount: 1000000 })).status).toBe(201);
    expect((await api.post('/api/budgets', { categoryId: null, amount: 5 })).status).toBe(409);

    await spend({ amount: 6000, categoryId: cat('Supermercado').id, description: 'Coto' });
    await spend({ amount: 3000, categoryId: comida.id, description: 'Almuerzo' });
    // Con tarjeta también cuenta (por fecha de compra).
    await api.post('/api/transactions', { kind: 'expense', cardId: card.id, amount: 0.5, categoryId: cat('Delivery').id, description: 'Rappi' });

    let list = (await api.get(`/api/budgets?month=${month}`)).body;
    expect(list.items[0].categoryId).toBeNull(); // el total, primero
    let comidaB = list.items.find((x) => x.categoryId === comida.id);
    expect(comidaB.spent).toBe(9000.5);
    expect(comidaB.pct).toBe(90);
    expect(comidaB.status).toBe('warn');
    expect(comidaB.remaining).toBe(999.5);
    expect(comidaB.daysLeft).toBeGreaterThan(0);
    expect(comidaB.projected).toBeGreaterThanOrEqual(9000.5);

    let reminders = (await api.get('/api/reminders')).body;
    let item = reminders.find((r) => r.type === 'budget');
    expect(item).toMatchObject({ level: 'warn', title: 'Presupuesto de Comida', dismissable: true });
    expect(item.id).toBe(`budget:${b.body.id}:${month}:80`);

    expect((await api.post('/api/reminders/dismiss', { key: item.id })).status).toBe(200);
    reminders = (await api.get('/api/reminders')).body;
    expect(reminders.some((r) => r.type === 'budget')).toBe(false);

    // Al pasarse del tope vuelve a avisar.
    await spend({ amount: 2000, categoryId: cat('Kiosco y almacén').id, description: 'Kiosco' });
    reminders = (await api.get('/api/reminders')).body;
    item = reminders.find((r) => r.type === 'budget');
    expect(item).toMatchObject({ level: 'danger', id: `budget:${b.body.id}:${month}:100` });

    // El mes anterior no tiene gastos.
    list = (await api.get(`/api/budgets?month=${addMonths(month, -1)}`)).body;
    comidaB = list.items.find((x) => x.categoryId === comida.id);
    expect(comidaB).toMatchObject({ spent: 0, status: 'ok', daysLeft: null, perDay: null });

    // Editar y borrar.
    expect((await api.patch(`/api/budgets/${b.body.id}`, { amount: 20000, alertPct: 90 })).status).toBe(200);
    list = (await api.get('/api/budgets')).body;
    expect(list.items.find((x) => x.categoryId === comida.id)).toMatchObject({ amount: 20000, alertPct: 90, status: 'ok' });
    expect((await api.del(`/api/budgets/${b.body.id}`)).status).toBe(204);
  });

  test('sugerencias de presupuesto con el promedio de los meses anteriores', async () => {
    const hogar = cat('Hogar');
    await spend({ amount: 40000, categoryId: cat('Expensas').id, description: 'Expensas', date: addMonthsToDate(now, -1) });
    await spend({ amount: 50000, categoryId: cat('Expensas').id, description: 'Expensas', date: addMonthsToDate(now, -2) });
    const sug = (await api.get('/api/budgets/suggestions')).body;
    const h = sug.find((s) => s.categoryId === hogar.id);
    expect(h).toMatchObject({ average: 45000, amount: 45000 });
    // El total ya tiene presupuesto: no se sugiere.
    expect(sug.some((s) => s.categoryId === null)).toBe(false);

    const r = await api.post('/api/budgets/bulk', { items: [{ categoryId: hogar.id, amount: h.amount }, { categoryId: hogar.id, amount: 1 }] });
    expect(r.body.created).toBe(1);
    expect((await api.get('/api/budgets/suggestions')).body.some((s) => s.categoryId === hogar.id)).toBe(false);
  });

  test('gastos para revisar', async () => {
    const d = (months) => addMonthsToDate(now, months);
    // Cobro duplicado: mismo comercio, monto y tarjeta el mismo día.
    for (let i = 0; i < 2; i++) {
      await api.post('/api/transactions', { kind: 'expense', cardId: card.id, amount: 8999, description: 'MERPAGO*CINEMARK', categoryId: cat('Eventos').id });
    }
    // Una suscripción que subió: 2 meses iguales y el último más caro.
    await spend({ amount: 4500, description: 'Spotify', categoryId: cat('Música').id, date: d(-2) });
    await spend({ amount: 4500, description: 'Spotify', categoryId: cat('Música').id, date: d(-1) });
    await spend({ amount: 5400, description: 'Spotify', categoryId: cat('Música').id, date: now });
    // Algo que varía todos los meses no es un aumento.
    await spend({ amount: 30000, description: 'Edenor', categoryId: cat('Luz').id, date: d(-2) });
    await spend({ amount: 20000, description: 'Edenor', categoryId: cat('Luz').id, date: d(-1) });
    await spend({ amount: 21000, description: 'Edenor', categoryId: cat('Luz').id, date: now });
    // Gasto fuera de lo normal en Farmacia.
    for (let i = 0; i < 6; i++) await spend({ amount: 3000 + i * 100, description: `Farmacity ${i}`, categoryId: cat('Farmacia').id, date: d(-(i + 1)) });
    await spend({ amount: 60000, description: 'Farmacia Central', categoryId: cat('Farmacia').id, date: now });
    // Mucho más en Salidas que el promedio.
    for (const m of [-1, -2, -3]) await spend({ amount: 20000, description: 'Bar', categoryId: cat('Salidas').id, date: d(m) });
    await spend({ amount: 90000, description: 'Cumple', categoryId: cat('Salidas').id, date: now });

    const reminders = (await api.get('/api/reminders')).body.filter((r) => r.type === 'anomaly');
    const kinds = reminders.map((r) => r.kind).sort();
    expect(kinds).toEqual(['big', 'cat', 'dup', 'price']);
    expect(reminders.find((r) => r.kind === 'price')).toMatchObject({ title: 'Spotify subió 20%' });
    expect(reminders.find((r) => r.kind === 'dup').detail).toContain('el mismo día');
    expect(reminders.find((r) => r.kind === 'big').detail).toContain('Farmacia Central');
    const catItem = reminders.find((r) => r.kind === 'cat');
    expect(catItem.title).toBe('Más gasto en Entretenimiento');
    expect(catItem.id).toBe(`cat:${cat('Entretenimiento').id}:${month}`);

    // Descartar uno.
    await api.post('/api/reminders/dismiss', { key: reminders.find((r) => r.kind === 'dup').id });
    const after = (await api.get('/api/reminders')).body.filter((r) => r.type === 'anomaly');
    expect(after.map((r) => r.kind).sort()).toEqual(['big', 'cat', 'price']);
  });

  test('push: los avisos descartables se mandan una sola vez', async () => {
    const reminderService = require('../../src/services/reminderService');
    const user = await prisma.user.findFirst({ where: { email: { contains: run } } });
    const items = await reminderService.list(prisma, user.id);
    const first = reminderService.forPush(items);
    expect(first.some((i) => i.dismissable)).toBe(true);
    await reminderService.markNotified(prisma, user.id, first);
    const second = reminderService.forPush(await reminderService.list(prisma, user.id));
    expect(second.some((i) => i.dismissable)).toBe(false);
  });

  test('carga rápida: categorías más usadas y último medio de pago', async () => {
    const q = (await api.get('/api/transactions/quick?kind=expense')).body;
    expect(q.categories.length).toBeGreaterThan(3);
    expect(q.categories[0]).toMatchObject({ name: 'Farmacia', parentName: 'Salud' });
    expect(q.last).toMatchObject({ accountId: bank.id, cardId: null, currency: 'ARS' });
    expect((await api.get('/api/transactions/quick?kind=income')).body).toEqual({ categories: [], last: null });
    expect((await api.get('/api/transactions/quick?kind=transfer')).status).toBe(400);
  });
  test('presupuesto que acumula: lo que sobra o falta pasa al mes siguiente', async () => {
    const pets = cat('Mascotas');
    const b = (await api.post('/api/budgets', { categoryId: pets.id, amount: 10000, rollover: true })).body;
    let item = (await api.get('/api/budgets')).body.items.find((x) => x.id === b.id);
    // Recién activado no arrastra nada.
    expect(item).toMatchObject({ rollover: true, rolloverFrom: month, carry: 0, limit: 10000, amount: 10000 });

    // Como si se hubiera activado hace dos meses: sobraron 6000 y después faltaron 3000.
    await prisma.budget.update({ where: { id: b.id }, data: { rolloverFrom: addMonths(month, -2) } });
    await spend({ amount: 4000, categoryId: cat('Alimento').id, description: 'Balanceado', date: addMonthsToDate(now, -2) });
    await spend({ amount: 13000, categoryId: cat('Veterinaria').id, description: 'Vacunas', date: addMonthsToDate(now, -1) });
    await spend({ amount: 2000, categoryId: cat('Alimento').id, description: 'Piedras', date: now });
    item = (await api.get('/api/budgets')).body.items.find((x) => x.id === b.id);
    expect(item).toMatchObject({ carry: 3000, limit: 13000, spent: 2000, remaining: 11000, status: 'ok' });
    // Mirando el mes anterior: arrastraba 6000 y se gastaron 13000 de 16000.
    const prev = (await api.get(`/api/budgets?month=${addMonths(month, -1)}`)).body.items.find((x) => x.id === b.id);
    expect(prev).toMatchObject({ carry: 6000, limit: 16000, spent: 13000, remaining: 3000 });
    // Antes de activarlo no arrastra.
    const before = (await api.get(`/api/budgets?month=${addMonths(month, -3)}`)).body.items.find((x) => x.id === b.id);
    expect(before).toMatchObject({ carry: 0, limit: 10000 });

    // Si en total se pasó, el tope del mes baja (y puede quedar en negativo).
    await spend({ amount: 30000, categoryId: cat('Veterinaria').id, description: 'Cirugía', date: addMonthsToDate(now, -1) });
    item = (await api.get('/api/budgets')).body.items.find((x) => x.id === b.id);
    expect(item).toMatchObject({ carry: -27000, limit: -17000, status: 'over', pct: 100 });

    // Desactivarlo y volver a activarlo empieza de cero.
    await api.patch(`/api/budgets/${b.id}`, { rollover: false });
    item = (await api.get('/api/budgets')).body.items.find((x) => x.id === b.id);
    expect(item).toMatchObject({ rollover: false, rolloverFrom: null, carry: 0, limit: 10000 });
    await api.patch(`/api/budgets/${b.id}`, { rollover: true });
    item = (await api.get('/api/budgets')).body.items.find((x) => x.id === b.id);
    expect(item).toMatchObject({ rollover: true, rolloverFrom: month, carry: 0 });
    // Cambiar otro dato no reinicia lo acumulado.
    await prisma.budget.update({ where: { id: b.id }, data: { rolloverFrom: addMonths(month, -1) } });
    await api.patch(`/api/budgets/${b.id}`, { amount: 50000, rollover: true });
    item = (await api.get('/api/budgets')).body.items.find((x) => x.id === b.id);
    expect(item).toMatchObject({ rolloverFrom: addMonths(month, -1), carry: 50000 - 43000 });
    await api.del(`/api/budgets/${b.id}`);
  });
});
