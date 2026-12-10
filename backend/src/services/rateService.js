const AppError = require('../utils/AppError');
const { toNumber } = require('../utils/money');
const { fromDate, toDate, today } = require('../utils/dates');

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

// Convierte montos a la moneda principal con la última cotización a la fecha
// (o la primera posterior si no hay ninguna anterior). Las monedas sin
// cotización quedan en `missing` y suman 0.
async function converter(prisma, userId, baseCurrency) {
  const rows = await prisma.rate.findMany({ where: { userId }, orderBy: { date: 'asc' } });
  const byCur = new Map();
  for (const r of rows) {
    if (!byCur.has(r.currency)) byCur.set(r.currency, []);
    byCur.get(r.currency).push({ date: fromDate(r.date), rate: Number(r.rate) });
  }
  const missing = new Set();

  function rateFor(currency, date) {
    if (currency === baseCurrency) return 1;
    const list = byCur.get(currency);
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

module.exports = { list, upsert, remove, converter };
