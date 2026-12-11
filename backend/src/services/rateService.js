const AppError = require('../utils/AppError');
const { toNumber } = require('../utils/money');
const { fromDate, toDate, today } = require('../utils/dates');
const mepService = require('./mepService');

async function list(prisma, userId) {
  const rows = await prisma.rate.findMany({ where: { userId }, orderBy: [{ date: 'desc' }, { currency: 'asc' }], take: 500 });
  return rows.map((r) => ({ id: r.id, currency: r.currency, date: fromDate(r.date), rate: toNumber(r.rate) }));
}

async function upsert(prisma, userId, { currency, date = today(), rate }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (currency === user.baseCurrency) throw new AppError('La moneda principal no necesita cotización', 400);
  const r = await prisma.rate.upsert({
    where: { userId_currency_date: { userId, currency, date: toDate(date) } },
    create: { userId, currency, date: toDate(date), rate },
    update: { rate },
  });
  return { id: r.id, currency: r.currency, date: fromDate(r.date), rate: toNumber(r.rate) };
}

async function remove(prisma, userId, id) {
  const r = await prisma.rate.findFirst({ where: { id, userId } });
  if (!r) throw new AppError('Cotización no encontrada', 404);
  await prisma.rate.delete({ where: { id } });
}

// Convierte montos a la moneda principal. Entre pesos y dólares (y USDT, que
// se toma como dólar) usa el dólar MEP de la API a cada fecha; si no hay, o
// para otras monedas, la última cotización cargada a esa fecha (o la primera
// posterior). Las monedas sin cotización quedan en `missing` y suman 0.
async function converter(prisma, userId, baseCurrency) {
  const mep = await mepService.rates();
  const todayStr = today();
  const rows = await prisma.rate.findMany({ where: { userId }, orderBy: { date: 'asc' } });
  const byCur = new Map();
  for (const r of rows) {
    if (!byCur.has(r.currency)) byCur.set(r.currency, []);
    byCur.get(r.currency).push({ date: fromDate(r.date), rate: Number(r.rate) });
  }
  const missing = new Set();

  const dollar = (c) => c === 'USD' || c === 'USDT';
  function rateFor(currency, date = todayStr) {
    if (currency === baseCurrency) return 1;
    if (baseCurrency === 'ARS' && dollar(currency)) {
      const m = mep.rateAt(date, date === todayStr);
      if (m) return m;
    }
    if (dollar(baseCurrency) && currency === 'ARS') {
      const m = mep.rateAt(date, date === todayStr);
      if (m) return 1 / m;
    }
    const list = byCur.get(currency) ?? (currency === 'USDT' ? byCur.get('USD') : undefined);
    if (!list) return null;
    let found = list[0].rate;
    for (const r of list) {
      if (r.date > date) break;
      found = r.rate;
    }
    return found;
  }

  function convert(amount, currency, date = today()) {
    const r = rateFor(currency, date);
    if (r === null) {
      missing.add(currency);
      return 0;
    }
    return Math.round(amount * r * 100) / 100;
  }

  return { convert, rateFor, missing };
}

// Pasa un monto de una moneda a otra. Entre pesos y dólares usa el dólar MEP
// (de la API, a la fecha); si no hay, o para otras monedas, las cotizaciones
// cargadas por el usuario. Devuelve null si no se puede convertir.
async function exchange(prisma, user, amount, from, to, date = today()) {
  if (from === to) return amount;
  const round = (n) => Math.round(n * 100) / 100;
  if ((from === 'USD' && to === 'ARS') || (from === 'ARS' && to === 'USD')) {
    const { rateAt } = await mepService.rates();
    const m = rateAt(date, date === today());
    if (m) return round(from === 'USD' ? amount * m : amount / m);
  }
  const { rateFor } = await converter(prisma, user.id, user.baseCurrency);
  const rFrom = rateFor(from, date);
  const rTo = rateFor(to, date);
  if (rFrom === null || rTo === null) return null;
  return round((amount * rFrom) / rTo);
}

// Dólar MEP del día (o la cotización del dólar cargada si la API no responde).
async function mep(prisma, user) {
  const cur = await mepService.getCurrent();
  if (cur) return { rate: cur.rate, source: 'api', updatedAt: cur.updatedAt };
  const manual = await exchange(prisma, user, 1, 'USD', 'ARS');
  return manual ? { rate: manual, source: 'manual', updatedAt: null } : null;
}

module.exports = { list, upsert, remove, converter, exchange, mep };
