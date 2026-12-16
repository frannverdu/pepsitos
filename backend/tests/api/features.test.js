// Funciones agregadas después: subcategorías, sugerencias, gastos fijos, metas,
// patrimonio, reportes, recordatorios, importador y usuarios. Mismo esquema que
// flow.test.js: usuarios propios que se borran al terminar.
require('dotenv').config({ quiet: true });
const { execSync } = require('node:child_process');
const path = require('node:path');

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;
if (TEST_DB) {
  process.env.DATABASE_URL = TEST_DB;
  process.env.JWT_SECRET = 'test-secret';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.VAPID_PUBLIC_KEY;
}

const request = require('supertest');
const bcrypt = require('bcrypt');
const { addMonths, addMonthsToDate, monthOf, today } = require('../../src/utils/dates');

describeDb('Funciones nuevas contra MySQL', () => {
  let app;
  let prisma;
  const tokens = {};
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const emails = { admin: `admin-${run}@test.local`, yo: `yo2-${run}@test.local` };
  let as = 'yo';
  const auth = (r) => r.set('Authorization', `Bearer ${tokens[as]}`);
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
    for (const [k, email] of Object.entries(emails)) {
      const u = await prisma.user.create({ data: { email, name: k, passwordHash, isAdmin: k === 'admin' } });
      await ensureDefaults(prisma, u.id);
      tokens[k] = (await request(app).post('/api/auth/login').send({ email, password: 'secreta' })).body.token;
    }
    cats = (await api.get('/api/categories')).body;
    bank = (await api.post('/api/accounts', { name: 'Banco', currency: 'ARS', initialBalance: 500000 })).body;
    card = (await api.post('/api/cards', { name: 'Visa', closingDay: 25, dueDay: 5, creditLimit: 1000000 })).body;
  }, 120000);

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: run } } });
    await prisma?.$disconnect();
  });

  test('subcategorías: árbol, filtro y resumen agrupado', async () => {
    const comida = cat('Comida');
    const sup = cat('Supermercado');
    expect(sup.parentId).toBe(comida.id);
    expect(sup.parentName).toBe('Comida');

    const sub = (await api.post('/api/categories', { name: 'Verdulería', parentId: comida.id })).body;
    expect(sub.kind).toBe('expense');
    // No se puede anidar más de un nivel.
    expect((await api.post('/api/categories', { name: 'X', parentId: sub.id })).status).toBe(400);

    const month = monthOf(today());
    await api.post('/api/transactions', { kind: 'expense', accountId: bank.id, amount: 1000, description: 'Verdu del barrio', categoryId: sub.id });
    await api.post('/api/transactions', { kind: 'expense', accountId: bank.id, amount: 3000, description: 'Coto', categoryId: sup.id });

    const list = (await api.get(`/api/transactions?month=${month}&categoryId=${comida.id}`)).body;
    expect(list.length).toBe(2);
    expect(list.find((t) => t.description === 'Coto').categoryParentName).toBe('Comida');

    const sum = (await api.get(`/api/summary?month=${month}`)).body;
    const top = sum.byCategory.find((c) => c.name === 'Comida');
    expect(top.total).toBe(4000);
    expect(top.children.map((c) => c.name)).toEqual(['Supermercado', 'Verdulería']);

    // Al borrar la subcategoría sus movimientos pasan a la de arriba.
    expect((await api.del(`/api/categories/${sub.id}`)).status).toBe(204);
    const after = (await api.get(`/api/transactions?month=${month}&q=verdu`)).body;
    expect(after[0].categoryId).toBe(comida.id);
    cats = (await api.get('/api/categories')).body;
  });

  test('sugerencias por descripción', async () => {
    const r = (await api.get('/api/transactions/suggestions?q=cot')).body;
    expect(r[0].description).toBe('Coto');
    expect(r[0].categoryName).toBe('Supermercado');
    expect(r[0].accountId).toBe(bank.id);
    expect((await api.get('/api/transactions/suggestions?q=COTO SUC 12')).body[0].categoryName).toBe('Supermercado');
  });

  test('gastos fijos: automáticos atrasados, pendientes, registrar y saltear', async () => {
    const t = today();
    const start = addMonthsToDate(t, -2);
    // Suscripción en dólares en la tarjeta, automática, con fecha de hace dos meses:
    // no se cargan los meses anteriores, solo desde hoy (el de este mes, hoy o más adelante).
    const netflix = (await api.post('/api/recurring', {
      description: 'Netflix', amount: 12.99, currency: 'USD', cardId: card.id, categoryId: cat('Suscripciones').id, nextDate: start,
    })).body;
    expect(netflix.currency).toBe('USD');
    const txs = await prisma.transaction.findMany({ where: { recurringId: netflix.id }, orderBy: { date: 'asc' } });
    expect(txs.length).toBeLessThanOrEqual(1);
    expect(txs.every((x) => x.date.toISOString().slice(0, 10) >= t)).toBe(true);
    expect(netflix.nextDate >= t).toBe(true);
    expect(txs.every((x) => x.currency === 'USD' && x.cardId === card.id)).toBe(true);

    // Alquiler manual: queda pendiente y se registra con otro monto.
    const rent = (await api.post('/api/recurring', {
      description: 'Alquiler', amount: 300000, accountId: bank.id, nextDate: t, autoCreate: false, categoryId: cat('Hogar').id,
    })).body;
    expect(rent.due).toBe(true);
    const reminders = (await api.get('/api/reminders')).body;
    expect(reminders.some((r) => r.recurringId === rent.id)).toBe(true);
    const reg = await api.post(`/api/recurring/${rent.id}/register`, { amount: 310000 });
    expect(reg.status).toBe(201);
    expect(Number(reg.body[0].amount)).toBe(310000);
    const list = (await api.get('/api/recurring')).body;
    const rentAfter = list.find((r) => r.id === rent.id);
    expect(rentAfter.due).toBe(false);
    expect(rentAfter.nextDate).toBe(addMonthsToDate(t, 1));

    const skipped = (await api.post(`/api/recurring/${rent.id}/skip`)).body;
    expect(skipped.nextDate).toBe(addMonthsToDate(t, 2));

    // Con fecha de fin pasada nace terminado y no carga nada para atrás.
    const old = (await api.post('/api/recurring', {
      description: 'Gimnasio', amount: 20000, accountId: bank.id, nextDate: addMonthsToDate(t, -3), endDate: addMonthsToDate(t, -2),
    })).body;
    expect(old.active).toBe(false);
    expect(await prisma.transaction.count({ where: { recurringId: old.id } })).toBe(0);

    // Un ingreso fijo no puede ir a la tarjeta.
    expect((await api.post('/api/recurring', { kind: 'income', description: 'X', amount: 1, cardId: card.id, nextDate: t })).status).toBe(400);
  });

  test('metas de ahorro', async () => {
    const target = addMonthsToDate(today(), 3);
    const goal = (await api.post('/api/goals', { name: 'Viaje', targetAmount: 1000, currency: 'USD', targetDate: target })).body;
    expect(goal.saved).toBe(0);
    expect(goal.monthsLeft).toBe(4);
    expect(goal.perMonth).toBe(250);
    const g2 = (await api.post(`/api/goals/${goal.id}/contributions`, { amount: 400 })).body;
    expect(g2.saved).toBe(400);
    expect(g2.progress).toBe(40);
    const g3 = (await api.post(`/api/goals/${goal.id}/contributions`, { amount: -100, note: 'retiro' })).body;
    expect(g3.saved).toBe(300);
    const retiro = g3.contributions.find((c) => c.note === 'retiro');
    expect((await api.del(`/api/goals/${goal.id}/contributions/${retiro.id}`)).body.saved).toBe(400);

    // Meta atada a una cuenta: sigue su saldo y la moneda tiene que coincidir.
    const usd = (await api.post('/api/accounts', { name: 'Caja USD', currency: 'USD', initialBalance: 700 })).body;
    expect((await api.post('/api/goals', { name: 'Auto', targetAmount: 5000, accountId: usd.id })).status).toBe(400);
    const linked = (await api.post('/api/goals', { name: 'Auto', targetAmount: 5000, currency: 'USD', accountId: usd.id })).body;
    expect(linked.saved).toBe(700);
    expect((await api.post(`/api/goals/${linked.id}/contributions`, { amount: 10 })).status).toBe(400);
  });

  test('patrimonio: valuaciones y patrimonio neto', async () => {
    await api.post('/api/rates', { currency: 'USD', rate: 1000 });
    const before = (await api.get('/api/summary')).body;
    const btc = (await api.post('/api/assets', { name: 'Bitcoin', type: 'crypto', currency: 'USD', quantity: 0.01, unitPrice: 60000, invested: 500 })).body;
    expect(btc.value).toBe(600);
    expect(btc.gain).toBe(100);
    expect(btc.valuations.length).toBe(1);
    const upd = (await api.patch(`/api/assets/${btc.id}`, { unitPrice: 70000 })).body;
    expect(upd.value).toBe(700);
    const ov = (await api.get('/api/assets/overview')).body;
    expect(ov.total).toBe(700000);
    expect(ov.byType[0].type).toBe('crypto');
    expect(ov.history[ov.history.length - 1].total).toBe(700000);
    const after = (await api.get('/api/summary')).body;
    // El patrimonio no se suma al saldo del resumen: se ve solo en su pantalla.
    expect(after.investments).toBeUndefined();
    expect(after.netWorth).toBe(before.netWorth);
    // El saldo es lo de las cuentas: la deuda de tarjetas no se resta.
    expect(after.netWorth).toBe(after.assets);
    expect((await api.post('/api/assets', { name: 'X', type: 'other' })).status).toBe(400);
  });

  test('patrimonio en pesos o dólares con el dólar MEP de la API', async () => {
    const mepService = require('../../src/services/mepService');
    const realFetch = global.fetch;
    process.env.MEP_URL = 'https://mep.test/actual';
    process.env.MEP_HISTORY_URL = 'https://mep.test/historia';
    global.fetch = async (url) => ({
      ok: true,
      json: async () => (String(url).includes('historia')
        ? [{ casa: 'bolsa', compra: 900, venta: 1100, fecha: '2020-01-01' }]
        : { casa: 'bolsa', compra: 1190, venta: 1200, fechaActualizacion: '2026-12-11T15:00:00.000Z' }),
    });
    mepService.reset();
    try {
      const house = (await api.post('/api/assets', { name: 'Depto', type: 'real_estate', currency: 'ARS', value: 1200000 })).body;
      const ars = (await api.get('/api/assets/overview?currency=ARS')).body;
      expect(ars.currency).toBe('ARS');
      expect(ars.mep).toEqual({ rate: 1200, source: 'api', updatedAt: '2026-12-11T15:00:00.000Z' });
      // Bitcoin del test anterior: US$ 700 al MEP 1200 = 840.000 + depto 1.200.000.
      expect(ars.total).toBe(2040000);
      const usd = (await api.get('/api/assets/overview?currency=USD')).body;
      expect(usd.currency).toBe('USD');
      expect(usd.total).toBe(1700);
      expect(usd.values[house.id]).toBe(1000);
      expect(usd.history[usd.history.length - 1].total).toBe(1700);
      // Si la API se cae se usa lo último que se trajo.
      global.fetch = async () => { throw new Error('sin red'); };
      expect((await api.get('/api/assets/overview?currency=USD')).body.total).toBe(1700);
      await api.del(`/api/assets/${house.id}`);
    } finally {
      global.fetch = realFetch;
      delete process.env.MEP_URL;
      delete process.env.MEP_HISTORY_URL;
      mepService.reset();
    }
  });

  test('patrimonio: bienes compartidos suman solo tu parte', async () => {
    const before = (await api.get('/api/assets/overview?currency=ARS')).body.total;
    const flat = (await api.post('/api/assets', { name: 'Depto con mi hermana', type: 'real_estate', currency: 'ARS', value: 1000000, share: 50, invested: 400000 })).body;
    expect(flat).toMatchObject({ value: 1000000, share: 50, myValue: 500000, gain: 100000, gainPct: 25 });
    const after = (await api.get('/api/assets/overview?currency=ARS')).body;
    expect(after.total).toBe(before + 500000);
    expect(after.values[flat.id]).toBe(500000);
    // Sin share es todo tuyo.
    const car = (await api.post('/api/assets', { name: 'Auto', type: 'vehicle', currency: 'ARS', value: 300000 })).body;
    expect(car).toMatchObject({ share: 100, myValue: 300000 });
    expect((await api.patch(`/api/assets/${flat.id}`, { share: 0 })).status).toBe(400);
    expect((await api.patch(`/api/assets/${flat.id}`, { share: 25 })).body.myValue).toBe(250000);
    await api.del(`/api/assets/${flat.id}`);
    await api.del(`/api/assets/${car.id}`);
  });

  test('patrimonio: precios de mercado automáticos, por moneda y desactualizados', async () => {
    const priceService = require('../../src/services/priceService');
    const realFetch = global.fetch;
    process.env.PRICES_CRYPTO_URL = 'https://cg.test';
    process.env.PRICES_MARKET_URL = 'https://mk.test';
    global.fetch = async (url) => {
      const u = String(url);
      let body = [];
      if (u.includes('simple/price')) body = { ethereum: { usd: 3000 } };
      else if (u.includes('/search')) body = { coins: [] };
      else if (u.endsWith('/live/arg_cedears')) body = [{ symbol: 'AAPL', c: 20000 }, { symbol: 'AAPLD', c: 17.5 }];
      else if (u.endsWith('/live/arg_bonds')) body = [{ symbol: 'AL30', c: 85000 }];
      else if (u.endsWith('/live/usa_stocks')) body = [{ symbol: 'MELI', c: 1400 }];
      return { ok: true, json: async () => body };
    };
    priceService.clearCache();
    try {
      const eth = (await api.post('/api/assets', { name: 'Ether', type: 'crypto', currency: 'USD', ticker: 'ETH', quantity: 0.5, unitPrice: 2000 })).body;
      const cedear = (await api.post('/api/assets', { name: 'Apple', type: 'stock', currency: 'USD', ticker: 'aapl', quantity: 10, unitPrice: 15 })).body;
      const bond = (await api.post('/api/assets', { name: 'AL30', type: 'bond', currency: 'ARS', ticker: 'AL30', quantity: 1000, unitPrice: 800 })).body;
      const lost = (await api.post('/api/assets', { name: 'Raro', type: 'crypto', currency: 'USD', ticker: 'ZZZ', quantity: 1, unitPrice: 1 })).body;
      expect(eth.auto).toBe(true);

      // En dólares: la acción de EE.UU. si existe; si no (o con el ticker con D), el CEDEAR en dólares.
      expect((await api.get('/api/assets/quote?type=stock&ticker=MELI&currency=USD')).body).toMatchObject({ price: 1400, label: 'Acción en EE.UU. MELI' });
      expect((await api.get('/api/assets/quote?type=stock&ticker=AAPLD&currency=USD')).body).toMatchObject({ price: 17.5, label: 'CEDEAR AAPLD' });
      const q = (await api.get('/api/assets/quote?type=stock&ticker=AAPL&currency=USD')).body;
      expect(q).toMatchObject({ price: 17.5, label: 'CEDEAR AAPLD' });

      const r = (await api.post('/api/assets/prices', {})).body;
      expect(r.updated.map((x) => x.name).sort()).toEqual(['AL30', 'Apple', 'Ether']);
      expect(r.failed.map((x) => x.name)).toEqual(['Raro']);
      expect((await api.get(`/api/assets/${eth.id}`)).body).toMatchObject({ unitPrice: 3000, value: 1500 });
      expect((await api.get(`/api/assets/${cedear.id}`)).body).toMatchObject({ unitPrice: 17.5, value: 175 });
      // Los bonos cotizan cada 100 nominales.
      expect((await api.get(`/api/assets/${bond.id}`)).body).toMatchObject({ unitPrice: 850, value: 850000 });

      // Recién actualizados: con maxAgeMinutes no se vuelven a pedir.
      const again = (await api.post('/api/assets/prices', { maxAgeMinutes: 60 })).body;
      expect(again.updated).toEqual([]);
      expect(again.failed).toEqual([]);

      // Por moneda y desactualizados (los que se cargan a mano, más de 30 días).
      const house = (await api.post('/api/assets', { name: 'Casa vieja', type: 'real_estate', currency: 'ARS', value: 1000 })).body;
      await prisma.asset.update({ where: { id: house.id }, data: { updatedAt: new Date(Date.now() - 40 * 86400000) } });
      const ov = (await api.get('/api/assets/overview')).body;
      expect(ov.byCurrency.map((x) => x.currency)).toEqual(expect.arrayContaining(['ARS', 'USD']));
      expect(ov.stale.find((x) => x.id === house.id)?.days).toBeGreaterThanOrEqual(40);
      expect(ov.stale.some((x) => x.id === eth.id)).toBe(false);
      for (const a of [eth, cedear, bond, lost, house]) await api.del(`/api/assets/${a.id}`);
    } finally {
      global.fetch = realFetch;
      delete process.env.PRICES_CRYPTO_URL;
      delete process.env.PRICES_MARKET_URL;
      priceService.clearCache();
    }
  });

  test('ajustes: mueven el saldo pero no cuentan como gasto ni ingreso', async () => {
    const acc = (await api.post('/api/accounts', { name: 'Efectivo ajuste', currency: 'ARS', initialBalance: 10000 })).body;
    // Una primera consulta para que se generen los gastos fijos pendientes antes de medir.
    await api.get('/api/summary');
    await new Promise((r) => setTimeout(r, 300));
    const before = (await api.get('/api/summary')).body;
    const lost = (await api.post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 2500, description: 'Se me cayó', adjustment: true, categoryId: cat('Comida').id })).body[0];
    expect(lost.adjustment).toBe(true);
    expect(lost.categoryId).toBeNull();
    await api.post('/api/transactions', { kind: 'income', accountId: acc.id, amount: 500, description: 'Encontré', adjustment: true });
    const after = (await api.get('/api/summary')).body;
    expect(after.expense).toBe(before.expense);
    expect(after.income).toBe(before.income);
    const accounts = (await api.get('/api/accounts')).body;
    expect(accounts.find((a) => a.id === acc.id).balance).toBe(8000);
    // Se puede desmarcar: pasa a contar como gasto.
    await api.patch(`/api/transactions/${lost.id}`, { adjustment: false });
    expect((await api.get('/api/summary')).body.expense).toBe(before.expense + 2500);
    // La forma de pago propuesta es la del último gasto cargado.
    const q = (await api.get('/api/transactions/quick?kind=expense')).body;
    expect(q.last.accountId).toBe(acc.id);
    await api.del(`/api/accounts/${acc.id}`);
  });

  test('gasto fijo en dólares pagado desde una cuenta en pesos', async () => {
    // USD a 1000 lo cargó el test de patrimonio; sin la API del MEP se usa esa.
    const acc = (await api.post('/api/accounts', { name: 'Pesos fijo', currency: 'ARS', initialBalance: 100000 })).body;
    const r = (await api.post('/api/recurring', {
      description: 'Google One', amount: 1.99, currency: 'USD', accountId: acc.id, nextDate: today(), autoCreate: true,
    })).body;
    expect(r.currency).toBe('USD');
    expect(r.chargeCurrency).toBe('ARS');
    const txs = (await api.get(`/api/transactions?accountId=${acc.id}`)).body;
    const t = txs.find((x) => x.description === 'Google One');
    expect(t.currency).toBe('ARS');
    expect(t.amount).toBe(1990);
    expect(t.originalAmount).toBe(1.99);
    expect(t.originalCurrency).toBe('USD');
    // Un gasto en pesos se puede pasar a precio en dólares (y volver).
    const plain = (await api.post('/api/transactions', { kind: 'expense', accountId: acc.id, amount: 1.99, description: 'Google viejo' })).body[0];
    const usd = (await api.patch(`/api/transactions/${plain.id}`, { originalCurrency: 'USD', originalAmount: 1.99, amount: 1990 })).body;
    expect(usd).toMatchObject({ amount: 1990, currency: 'ARS', originalAmount: 1.99, originalCurrency: 'USD' });
    const back = (await api.patch(`/api/transactions/${plain.id}`, { originalCurrency: null, amount: 2000 })).body;
    expect(back).toMatchObject({ amount: 2000, originalAmount: null, originalCurrency: null });
    const mep = (await api.get('/api/rates/mep')).body;
    expect(mep).toEqual({ rate: 1000, source: 'manual', updatedAt: null });
    await api.del(`/api/recurring/${r.id}`);
    await api.del(`/api/accounts/${acc.id}`);
  });

  test('reportes de evolución', async () => {
    const r = (await api.get('/api/reports/evolution?months=6')).body;
    expect(r.months.length).toBe(6);
    expect(r.series[5].month).toBe(monthOf(today()));
    expect(r.series[5].expense).toBeGreaterThan(0);
    expect(r.categories.find((c) => c.name === 'Comida').current).toBe(4000);
    expect((await api.get('/api/reports/evolution?months=1')).status).toBe(400);
  });

  test('importar resumen pegado: cuotas, dólares, devoluciones y duplicados', async () => {
    const st = addMonths(monthOf(today()), 1);
    const [y, m] = st.split('-');
    const yy = y.slice(2);
    const text = [
      `03/${m}/${yy} * MERPAGO*COTO SUC 45 001234 15.000,00`,
      `05/${m}/${yy} SPOTIFY P1234 USD 4,99`,
      `10/${m}/${yy} FRAVEGA C.02/03 20.000,00`,
      `12/${m}/${yy} DEVOLUCION ZARA 1.500,00-`,
      'SALDO ANTERIOR 120.000,00',
      `14/${m}/${yy} SU PAGO EN PESOS 100.000,00-`,
    ].join('\n');
    const prev = await api.post('/api/import/preview', { cardId: card.id, statementMonth: st, text });
    expect(prev.status).toBe(200);
    const items = prev.body.items;
    expect(items.map((i) => i.description)).toEqual(['MERPAGO*COTO SUC 45', 'SPOTIFY P1234', 'FRAVEGA', 'DEVOLUCION ZARA']);
    expect(items[0].categoryName).toBe('Supermercado'); // por historial ("Coto")
    expect(items[1]).toMatchObject({ currency: 'USD', amount: 4.99, categoryName: 'Música', categoryParentName: 'Suscripciones' });
    expect(items[2]).toMatchObject({ installmentNumber: 2, installmentTotal: 3 });
    expect(items[3].kind).toBe('income');

    const r = await api.post('/api/import/commit', { cardId: card.id, statementMonth: st, items });
    expect(r.status).toBe(201);
    expect(r.body.created).toBe(5); // la compra en cuotas carga la 2 y la 3
    const fravega = await prisma.transaction.findMany({ where: { cardId: card.id, description: 'FRAVEGA' }, orderBy: { installmentNumber: 'asc' } });
    expect(fravega.map((f) => [f.installmentNumber, f.statementMonth])).toEqual([[2, st], [3, addMonths(st, 1)]]);

    // Importar lo mismo otra vez marca duplicados.
    const again = (await api.post('/api/import/preview', { cardId: card.id, statementMonth: st, text })).body;
    expect(again.items.every((i) => i.duplicateOf)).toBe(true);

    expect((await api.post('/api/import/preview', { cardId: card.id, statementMonth: st, text: 'nada útil' })).status).toBe(422);
    // Ya no se leen archivos en el servidor: solo texto.
    expect((await api.post('/api/import/preview', { cardId: card.id, statementMonth: st, file: 'JVBERi0=', mediaType: 'application/pdf' })).status).toBe(400);
    expect(again).toMatchObject({ cardId: card.id, statementMonth: st, existing: 4, detected: { card: false, month: false } });
  });

  test('importar: deduce la tarjeta y el resumen del texto', async () => {
    const other = (await api.post('/api/cards', { name: 'Mastercard BBVA', closingDay: 20, dueDay: 2, creditLimit: 500000 })).body;
    const st = addMonths(monthOf(today()), -1);
    const [y, m] = st.split('-');
    const lines = [`03/${m}/${y.slice(2)} KIOSCO LA ESQUINA 2.300,00`, `08/${m}/${y.slice(2)} PEDIDOSYA 11.200,00`];
    // Con el nombre de la tarjeta y la fecha de cierre en el texto.
    let r = (await api.post('/api/import/preview', { text: ['RESUMEN MASTERCARD - BBVA', `CIERRE ANTERIOR 20/01/20`, `CIERRE ACTUAL 20/${m}/${y}`, ...lines].join('\n') })).body;
    expect(r).toMatchObject({ cardId: other.id, statementMonth: st, detected: { card: true, month: true }, existing: 0 });
    expect(r.items).toHaveLength(2);
    // Sin cierre: el resumen donde cae el último consumo (cierra el 20, así que el 08 va en ese mes).
    r = (await api.post('/api/import/preview', { text: ['Mastercard', ...lines].join('\n') })).body;
    expect(r).toMatchObject({ cardId: other.id, statementMonth: st, detected: { card: true, month: true } });
    // Si el texto no nombra ninguna tarjeta, la primera; la elegida a mano manda.
    r = (await api.post('/api/import/preview', { text: lines.join('\n') })).body;
    expect(r).toMatchObject({ cardId: card.id, detected: { card: false } });
    r = (await api.post('/api/import/preview', { cardId: other.id, statementMonth: st, text: lines.join('\n') })).body;
    expect(r).toMatchObject({ cardId: other.id, statementMonth: st, detected: { card: false, month: false } });
    await api.del(`/api/cards/${other.id}`);
  });

  test('recordatorios de tarjeta y push sin configurar', async () => {
    const r = (await api.get('/api/reminders')).body;
    expect(Array.isArray(r)).toBe(true);
    const push = (await api.get('/api/reminders/push')).body;
    expect(push).toMatchObject({ enabled: false, publicKey: null, subscriptions: 0 });
    expect((await api.post('/api/reminders/push/subscribe', { endpoint: 'https://push.example.com/x', keys: { p256dh: 'a', auth: 'b' } })).status).toBe(400);
  });

  test('usuarios: solo el admin, cada uno con sus datos', async () => {
    expect((await api.get('/api/users')).status).toBe(403);
    expect((await api.get('/api/auth/me')).body.isAdmin).toBe(false);
    as = 'admin';
    const list = (await api.get('/api/users')).body;
    expect(list.some((u) => u.email === emails.yo)).toBe(true);
    const nuevo = await api.post('/api/users', { email: `nuevo-${run}@test.local`, name: 'Nuevo', password: 'clave123' });
    expect(nuevo.status).toBe(201);
    expect((await api.post('/api/users', { email: `nuevo-${run}@test.local`, password: 'clave123' })).status).toBe(409);
    const me = (await api.get('/api/auth/me')).body;
    expect((await api.patch(`/api/users/${me.id}`, { isAdmin: false })).status).toBe(400);
    expect((await api.del(`/api/users/${me.id}`)).status).toBe(400);

    // El nuevo entra, tiene categorías iniciales y no ve nada del resto.
    const login = await request(app).post('/api/auth/login').send({ email: `nuevo-${run}@test.local`, password: 'clave123' });
    tokens.nuevo = login.body.token;
    as = 'nuevo';
    expect((await api.get('/api/categories')).body.length).toBeGreaterThan(10);
    expect((await api.get('/api/accounts')).body).toEqual([]);
    expect((await api.get('/api/recurring')).body).toEqual([]);
    expect((await api.get(`/api/goals`)).body).toEqual([]);
    expect((await api.get(`/api/cards/${card.id}`)).status).toBe(404);

    // Cambio de contraseña.
    expect((await api.post('/api/auth/me/password', { current: 'mal', password: 'otra123' })).status).toBe(400);
    const changed = await api.post('/api/auth/me/password', { current: 'clave123', password: 'otra123' });
    expect(changed.status).toBe(200);
    // Devuelve un token nuevo: el anterior deja de servir.
    expect((await api.get('/api/auth/me')).status).toBe(401);
    tokens[as] = changed.body.token;
    expect((await api.get('/api/auth/me')).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: `nuevo-${run}@test.local`, password: 'otra123' })).status).toBe(200);

    as = 'admin';
    expect((await api.del(`/api/users/${nuevo.body.id}`)).status).toBe(204);
    as = 'yo';
  });
});
