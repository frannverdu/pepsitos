const AppError = require('../utils/AppError');
const { addMonths, fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const { toNumber } = require('../utils/money');
const rateService = require('./rateService');

// Presupuestos mensuales: un tope por categoría (con sus subcategorías) o para el
// total de gastos. Se comparan con lo gastado en el mes, convertido a la moneda
// principal, igual que el resumen: las compras con tarjeta cuentan por la fecha
// de compra y las cuotas por la fecha de cada cuota.
// Si acumula (rollover), lo que sobra de un mes se suma al tope del siguiente y
// lo que se pasó se resta, desde el mes en que se activó.

const round2 = (n) => Math.round(n * 100) / 100;
const HISTORY = 3;

async function getOwned(prisma, userId, id) {
  const b = await prisma.budget.findFirst({ where: { id, userId } });
  if (!b) throw new AppError('Presupuesto no encontrado', 404);
  return b;
}

// Gasto por categoría de cada mes entre `from` y `to` (YYYY-MM), en moneda principal.
// Devuelve mes -> { total, byCategory: Map(categoryId -> monto) } donde cada gasto
// suma en su categoría y también en la de arriba.
async function spending(prisma, user, from, to) {
  const { convert, missing } = await rateService.converter(prisma, user.id, user.baseCurrency);
  const rows = await prisma.transaction.findMany({
    where: {
      userId: user.id,
      kind: 'expense',
      adjustment: false,
      date: { gte: toDate(`${from}-01`), lte: toDate(lastDayOfMonth(to)) },
    },
    select: { amount: true, currency: true, date: true, categoryId: true, category: { select: { parentId: true } } },
  });
  const months = new Map();
  for (let m = from; m <= to; m = addMonths(m, 1)) months.set(m, { total: 0, byCategory: new Map() });
  for (const r of rows) {
    const date = fromDate(r.date);
    const bucket = months.get(monthOf(date));
    const v = convert(toNumber(r.amount), r.currency, date);
    bucket.total += v;
    for (const id of [r.categoryId, r.category?.parentId]) {
      if (id) bucket.byCategory.set(id, (bucket.byCategory.get(id) ?? 0) + v);
    }
  }
  return { months, missing };
}

const spentIn = (bucket, categoryId) => (categoryId ? bucket.byCategory.get(categoryId) ?? 0 : bucket.total);

function daysInMonth(ym) {
  return Number(lastDayOfMonth(ym).slice(8, 10));
}

// Lo que se arrastra a `month` en un presupuesto que acumula: la suma de lo que
// sobró (o faltó, en negativo) en cada mes desde que se activó hasta el anterior.
function carryFor(b, months, month) {
  if (!b.rollover || !b.rolloverFrom || month <= b.rolloverFrom) return 0;
  const amount = toNumber(b.amount);
  let carry = 0;
  for (let m = b.rolloverFrom; m < month; m = addMonths(m, 1)) carry += amount - spentIn(months.get(m), b.categoryId);
  return round2(carry);
}

function serialize(b, months, month, now) {
  const carry = carryFor(b, months, month);
  // El tope del mes: el monto fijo más lo que se arrastra.
  const limit = round2(toNumber(b.amount) + carry);
  const spent = round2(spentIn(months.get(month), b.categoryId));
  const prev = [...months.keys()].filter((m) => m < month).slice(-HISTORY);
  const history = prev.map((m) => round2(spentIn(months.get(m), b.categoryId)));
  const withData = history.filter((x) => x > 0);
  const pct = limit > 0 ? Math.round((spent / limit) * 1000) / 10 : spent > 0 || limit < 0 ? 100 : 0;
  const remaining = round2(limit - spent);

  // En el mes en curso: cuánto queda por día y a cuánto se llega al ritmo actual.
  let daysLeft = null;
  let perDay = null;
  let projected = null;
  const current = monthOf(now);
  if (month === current) {
    const total = daysInMonth(month);
    const day = Number(now.slice(8, 10));
    daysLeft = total - day + 1;
    perDay = remaining > 0 ? round2(remaining / daysLeft) : 0;
    projected = round2((spent / day) * total);
  }

  return {
    id: b.id,
    categoryId: b.categoryId,
    name: b.category ? b.category.name : 'Total de gastos',
    parentName: b.category?.parent?.name ?? null,
    color: b.category?.color ?? b.category?.parent?.color ?? null,
    amount: toNumber(b.amount),
    rollover: b.rollover,
    rolloverFrom: b.rollover ? b.rolloverFrom : null,
    carry,
    limit,
    alertPct: b.alertPct,
    month,
    spent,
    remaining,
    pct,
    status: pct >= 100 ? 'over' : pct >= b.alertPct ? 'warn' : 'ok',
    daysLeft,
    perDay,
    projected,
    projectedPct: projected !== null && limit > 0 ? Math.round((projected / limit) * 100) : null,
    average: withData.length ? round2(withData.reduce((s, x) => s + x, 0) / withData.length) : null,
    history: prev.map((m, i) => ({ month: m, spent: history[i] })),
  };
}

const INCLUDE = { category: { select: { name: true, color: true, parent: { select: { name: true, color: true } } } } };

// Presupuestos del mes con lo gastado y los 3 meses anteriores para comparar.
async function list(prisma, user, { month = monthOf(today()), now = today() } = {}) {
  const budgets = await prisma.budget.findMany({ where: { userId: user.id }, include: INCLUDE });
  // Para los que acumulan hace falta lo gastado desde que se activó.
  const starts = budgets.filter((b) => b.rollover && b.rolloverFrom && b.rolloverFrom < month).map((b) => b.rolloverFrom);
  const from = [addMonths(month, -HISTORY), ...starts].sort()[0];
  const { months, missing } = await spending(prisma, user, from, month);
  const items = budgets
    .map((b) => serialize(b, months, month, now))
    // El total primero; después de más usado a menos usado.
    .sort((a, b) => Number(b.categoryId === null) - Number(a.categoryId === null) || b.pct - a.pct);
  return { month, baseCurrency: user.baseCurrency, items, missingRates: [...missing] };
}

// Propuesta para las categorías sin presupuesto: el promedio de los últimos 3
// meses completos, redondeado para arriba.
async function suggestions(prisma, user, now = today()) {
  const last = addMonths(monthOf(now), -1);
  const first = addMonths(last, -(HISTORY - 1));
  const { months } = await spending(prisma, user, first, last);
  const used = new Set((await prisma.budget.findMany({ where: { userId: user.id }, select: { categoryId: true } })).map((b) => b.categoryId));
  const categories = await prisma.category.findMany({
    where: { userId: user.id, kind: 'expense', archived: false, parentId: null },
    select: { id: true, name: true, color: true },
  });
  const roundUp = (v) => {
    const step = v >= 100000 ? 10000 : v >= 10000 ? 1000 : 100;
    return Math.ceil(v / step) * step;
  };
  const avgOf = (categoryId) => {
    const values = [...months.values()].map((b) => spentIn(b, categoryId)).filter((x) => x > 0);
    return values.length ? values.reduce((s, x) => s + x, 0) / values.length : 0;
  };
  const out = categories
    .filter((c) => !used.has(c.id))
    .map((c) => ({ categoryId: c.id, name: c.name, color: c.color, average: round2(avgOf(c.id)) }))
    .filter((c) => c.average > 0)
    .map((c) => ({ ...c, amount: roundUp(c.average) }))
    .sort((a, b) => b.average - a.average);
  if (!used.has(null)) {
    const average = avgOf(null);
    if (average > 0) out.unshift({ categoryId: null, name: 'Total de gastos', color: null, average: round2(average), amount: roundUp(average) });
  }
  return out;
}

async function checkCategory(prisma, userId, categoryId) {
  if (!categoryId) return;
  const c = await prisma.category.findFirst({ where: { id: categoryId, userId } });
  if (!c) throw new AppError('Categoría no encontrada', 404);
  if (c.kind !== 'expense') throw new AppError('El presupuesto tiene que ser de una categoría de gastos', 400);
}

async function checkUnique(prisma, userId, categoryId, exceptId) {
  const found = await prisma.budget.findFirst({ where: { userId, categoryId: categoryId ?? null, NOT: exceptId ? { id: exceptId } : undefined } });
  if (found) throw new AppError(categoryId ? 'Esa categoría ya tiene presupuesto' : 'Ya hay un presupuesto para el total de gastos', 409);
}

async function create(prisma, userId, data) {
  const categoryId = data.categoryId || null;
  await checkCategory(prisma, userId, categoryId);
  await checkUnique(prisma, userId, categoryId);
  const rollover = Boolean(data.rollover);
  const b = await prisma.budget.create({
    data: { userId, categoryId, amount: data.amount, alertPct: data.alertPct ?? 80, rollover, rolloverFrom: rollover ? monthOf(today()) : null },
  });
  return { id: b.id };
}

// Alta de varios a la vez (desde las sugerencias). Los que ya existen se saltean.
async function createMany(prisma, userId, items) {
  let created = 0;
  for (const item of items) {
    try {
      await create(prisma, userId, item);
      created++;
    } catch (err) {
      if (err.statusCode !== 409) throw err;
    }
  }
  return { created };
}

async function update(prisma, userId, id, data) {
  const current = await getOwned(prisma, userId, id);
  const patch = {};
  if (data.categoryId !== undefined) {
    patch.categoryId = data.categoryId || null;
    await checkCategory(prisma, userId, patch.categoryId);
    await checkUnique(prisma, userId, patch.categoryId, id);
  }
  if (data.amount !== undefined) patch.amount = data.amount;
  if (data.alertPct !== undefined) patch.alertPct = data.alertPct;
  // Al activarlo empieza a acumular desde este mes; al desactivarlo se pierde lo acumulado.
  if (data.rollover !== undefined && data.rollover !== current.rollover) {
    patch.rollover = data.rollover;
    patch.rolloverFrom = data.rollover ? monthOf(today()) : null;
  }
  await prisma.budget.update({ where: { id }, data: patch });
  return { id };
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.budget.delete({ where: { id } });
}

module.exports = { list, suggestions, create, createMany, update, remove };
