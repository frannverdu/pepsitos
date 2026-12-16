const AppError = require('../utils/AppError');
const { toCents, fromCents } = require('../utils/money');
const {
  addMonths, fromDate, monthOf, nextDay, statementDates, statementMonthFor, toDate, today,
} = require('../utils/dates');
const serialize = require('../utils/serialize');

async function getOwned(prisma, userId, id) {
  const c = await prisma.card.findFirst({ where: { id, userId } });
  if (!c) throw new AppError('Tarjeta no encontrada', 404);
  return c;
}

// Fechas reales cargadas para los resúmenes de una tarjeta: mes -> { closingDate, dueDate }.
async function overridesFor(prisma, cardId) {
  const rows = await prisma.statementOverride.findMany({ where: { cardId } });
  return Object.fromEntries(rows.map((r) => [r.month, { closingDate: fromDate(r.closingDate), dueDate: fromDate(r.dueDate) }]));
}

// Totales de todos los resúmenes de una tarjeta, en centavos:
// mes -> moneda -> { charged, refunded, paid }.
// Un consumo con precio en otra moneda (US$ 3,75 que costaron $ 6.160) se le debe a la
// tarjeta en esa moneda: va al total en dólares, no al de pesos. Lo cobrado en pesos es
// lo que costó (cuenta para gastos y reportes), no lo que pide la tarjeta.
// Moneda y monto que se le deben a la tarjeta por un consumo (o una suma de consumos).
function debtOf(currency, amount, originalCurrency, originalAmount) {
  return originalCurrency ? { currency: originalCurrency, amount: originalAmount } : { currency, amount };
}

async function totalsByMonth(prisma, cardId) {
  const map = {};
  const slot = (m, cur) => {
    map[m] ??= {};
    return (map[m][cur] ??= { charged: 0, refunded: 0, paid: 0 });
  };
  const charges = await prisma.transaction.groupBy({
    by: ['statementMonth', 'kind', 'currency', 'originalCurrency'],
    where: { cardId, kind: { in: ['expense', 'income'] } },
    _sum: { amount: true, originalAmount: true },
  });
  for (const r of charges) {
    const owed = debtOf(r.currency, r._sum.amount, r.originalCurrency, r._sum.originalAmount);
    slot(r.statementMonth, owed.currency)[r.kind === 'expense' ? 'charged' : 'refunded'] += toCents(owed.amount);
  }
  const payments = await prisma.transaction.groupBy({
    by: ['statementMonth', 'toCurrency'],
    where: { cardId, kind: 'card_payment' },
    _sum: { toAmount: true },
  });
  for (const r of payments) slot(r.statementMonth, r.toCurrency).paid += toCents(r._sum.toAmount);
  return map;
}

// Totales de un resumen listos para la API (en unidades, no centavos).
function formatTotals(monthTotals = {}) {
  return Object.fromEntries(Object.entries(monthTotals).map(([cur, t]) => [cur, {
    charged: fromCents(t.charged),
    refunded: fromCents(t.refunded),
    paid: fromCents(t.paid),
    balance: fromCents(t.charged - t.refunded - t.paid),
  }]));
}

function statementInfo(card, ym, overrides, totals, now = today()) {
  const dates = statementDates(card, ym, overrides[ym]);
  const prevClosing = statementDates(card, addMonths(ym, -1), overrides[addMonths(ym, -1)]).closingDate;
  const t = formatTotals(totals[ym]);
  const owed = Object.values(t).some((x) => x.balance > 0);
  let status;
  if (now <= prevClosing) status = 'future';
  else if (now <= dates.closingDate) status = 'open';
  else if (!owed) status = 'paid';
  else if (now > dates.dueDate) status = 'overdue';
  else status = 'closed';
  return { ...dates, totals: t, status, overridden: Boolean(overrides[ym]) };
}

// Tarjeta con lo usado del límite, el resumen abierto y el último cerrado.
async function withUsage(prisma, card) {
  const [overrides, totals] = await Promise.all([overridesFor(prisma, card.id), totalsByMonth(prisma, card.id)]);
  let used = 0;
  for (const m of Object.values(totals)) {
    const t = m[card.currency];
    if (t) used += t.charged - t.refunded - t.paid;
  }
  const current = statementMonthFor(serialize.card(card), today(), overrides);
  return {
    ...serialize.card(card),
    used: fromCents(used),
    available: fromCents(toCents(card.creditLimit) - used),
    currentStatement: statementInfo(card, current, overrides, totals),
    lastStatement: statementInfo(card, addMonths(current, -1), overrides, totals),
  };
}

async function list(prisma, userId) {
  const cards = await prisma.card.findMany({ where: { userId }, orderBy: [{ archived: 'asc' }, { name: 'asc' }] });
  return Promise.all(cards.map((c) => withUsage(prisma, c)));
}

async function get(prisma, userId, id) {
  return withUsage(prisma, await getOwned(prisma, userId, id));
}

async function checkPayAccount(prisma, userId, payAccountId) {
  if (!payAccountId) return;
  const a = await prisma.account.findFirst({ where: { id: payAccountId, userId } });
  if (!a) throw new AppError('Cuenta de pago no encontrada', 404);
}

async function create(prisma, userId, data) {
  await checkPayAccount(prisma, userId, data.payAccountId);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const c = await prisma.card.create({
    data: { ...data, currency: data.currency ?? user.baseCurrency, color: data.color || null, userId },
  });
  return get(prisma, userId, c.id);
}

// Recalcula a qué resumen va cada compra de la tarjeta, desde una fecha.
// Las cuotas se ubican a partir de la fecha de la primera.
async function reassignStatements(db, card, fromDateStr) {
  const overrides = await overridesFor(db, card.id);
  const rows = await db.transaction.findMany({
    where: { cardId: card.id, kind: { in: ['expense', 'income'] }, date: { gte: toDate(fromDateStr) } },
    select: { id: true, date: true, installmentGroup: true },
  });
  const groups = [...new Set(rows.map((r) => r.installmentGroup).filter(Boolean))];
  const singles = rows.filter((r) => !r.installmentGroup);

  for (const r of singles) {
    await db.transaction.update({
      where: { id: r.id },
      data: { statementMonth: statementMonthFor(card, fromDate(r.date), overrides) },
    });
  }
  for (const g of groups) {
    const parts = await db.transaction.findMany({ where: { installmentGroup: g }, orderBy: { installmentNumber: 'asc' } });
    const first = statementMonthFor(card, fromDate(parts[0].date), overrides);
    for (const p of parts) {
      await db.transaction.update({ where: { id: p.id }, data: { statementMonth: addMonths(first, p.installmentNumber - 1) } });
    }
  }
}

async function update(prisma, userId, id, data) {
  const before = await getOwned(prisma, userId, id);
  if (data.payAccountId !== undefined) await checkPayAccount(prisma, userId, data.payAccountId);
  if (data.color === '') data.color = null;
  await prisma.$transaction(async (db) => {
    const card = await db.card.update({ where: { id }, data });
    if (card.closingDay !== before.closingDay) {
      // Solo se mueven las compras posteriores al último resumen cerrado.
      const overrides = await overridesFor(db, id);
      const open = statementMonthFor(before, today(), overrides);
      const lastClosing = statementDates(before, addMonths(open, -1), overrides[addMonths(open, -1)]).closingDate;
      await reassignStatements(db, card, nextDay(lastClosing));
    }
  });
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.card.delete({ where: { id } });
}

// Todos los resúmenes de la tarjeta, del más nuevo al más viejo.
async function listStatements(prisma, userId, id) {
  const card = await getOwned(prisma, userId, id);
  const [overrides, totals] = await Promise.all([overridesFor(prisma, id), totalsByMonth(prisma, id)]);
  const current = statementMonthFor(card, today(), overrides);
  const months = Object.keys(totals).filter(Boolean);
  let lo = months.reduce((a, b) => (b < a ? b : a), current);
  const hi = months.reduce((a, b) => (b > a ? b : a), current);
  const out = [];
  for (let m = hi; m >= lo; m = addMonths(m, -1)) out.push(statementInfo(card, m, overrides, totals));
  return out;
}

async function getStatement(prisma, userId, id, month) {
  const card = await getOwned(prisma, userId, id);
  const [overrides, totals, items, payments] = await Promise.all([
    overridesFor(prisma, id),
    totalsByMonth(prisma, id),
    prisma.transaction.findMany({
      where: { cardId: id, statementMonth: month, kind: { in: ['expense', 'income'] } },
      include: serialize.TX_INCLUDE,
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.transaction.findMany({
      where: { cardId: id, statementMonth: month, kind: 'card_payment' },
      include: serialize.TX_INCLUDE,
      orderBy: { date: 'asc' },
    }),
  ]);
  return {
    card: serialize.card(card),
    ...statementInfo(card, month, overrides, totals),
    items: items.map(serialize.transaction),
    payments: payments.map(serialize.transaction),
  };
}

// Carga (o borra, sin fechas) las fechas reales de un resumen y reacomoda las compras.
async function setStatementDates(prisma, userId, id, month, { closingDate, dueDate }) {
  const card = await getOwned(prisma, userId, id);
  await prisma.$transaction(async (db) => {
    if (!closingDate) {
      await db.statementOverride.deleteMany({ where: { cardId: id, month } });
    } else {
      await db.statementOverride.upsert({
        where: { cardId_month: { cardId: id, month } },
        create: { cardId: id, month, closingDate: toDate(closingDate), dueDate: toDate(dueDate) },
        update: { closingDate: toDate(closingDate), dueDate: toDate(dueDate) },
      });
    }
    await reassignStatements(db, card, `${addMonths(month, -2)}-01`);
  });
  return getStatement(prisma, userId, id, month);
}

// Lo que viene: lo que hay que pagar de las tarjetas en los próximos meses, por
// mes de vencimiento. Junta el resumen cerrado sin pagar, el abierto y los que
// ya tienen cuotas cargadas. Un resumen vencido cuenta en el mes actual.
async function upcoming(prisma, userId, { now = today(), months = 6 } = {}) {
  const cards = await prisma.card.findMany({ where: { userId, archived: false }, orderBy: { name: 'asc' } });
  const first = monthOf(now);
  const last = addMonths(first, months - 1);
  const buckets = new Map();
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    buckets.set(m, { month: m, totals: {}, installments: {}, ending: 0, cards: [] });
  }
  const add = (obj, cur, cents) => { obj[cur] = (obj[cur] ?? 0) + cents; };

  for (const card of cards) {
    const [overrides, totals] = await Promise.all([overridesFor(prisma, card.id), totalsByMonth(prisma, card.id)]);
    const current = statementMonthFor(serialize.card(card), now, overrides);
    const stMonths = [];
    for (let m = addMonths(current, -6); m <= addMonths(current, months); m = addMonths(m, 1)) stMonths.push(m);
    const parts = await prisma.transaction.findMany({
      where: { cardId: card.id, kind: 'expense', installmentTotal: { gt: 1 }, statementMonth: { in: stMonths } },
      select: { statementMonth: true, currency: true, amount: true, originalCurrency: true, originalAmount: true, installmentNumber: true, installmentTotal: true },
    });
    for (const ym of stMonths) {
      const info = statementInfo(card, ym, overrides, totals, now);
      if (info.status === 'paid') continue;
      const amounts = Object.fromEntries(Object.entries(info.totals).filter(([, t]) => t.balance > 0).map(([cur, t]) => [cur, t.balance]));
      if (!Object.keys(amounts).length) continue;
      const key = info.dueDate < now ? first : monthOf(info.dueDate);
      const b = buckets.get(key);
      if (!b) continue;
      for (const [cur, v] of Object.entries(amounts)) add(b.totals, cur, toCents(v));
      for (const p of parts.filter((x) => x.statementMonth === ym)) {
        const owed = debtOf(p.currency, p.amount, p.originalCurrency, p.originalAmount);
        add(b.installments, owed.currency, toCents(owed.amount));
        if (p.installmentNumber === p.installmentTotal) b.ending += 1;
      }
      // Los vencidos de una misma tarjeta van juntos, en una sola fila.
      const prev = info.status === 'overdue' && b.cards.find((c) => c.id === card.id && c.status === 'overdue');
      if (prev) {
        for (const [cur, v] of Object.entries(amounts)) prev.amounts[cur] = fromCents(toCents(prev.amounts[cur] ?? 0) + toCents(v));
        prev.count += 1;
        continue;
      }
      b.cards.push({
        id: card.id, name: card.name, color: card.color, statementMonth: ym,
        closingDate: info.closingDate, dueDate: info.dueDate, status: info.status, amounts, count: 1,
      });
    }
  }

  const out = [...buckets.values()].map((b) => ({
    ...b,
    totals: Object.fromEntries(Object.entries(b.totals).map(([c, v]) => [c, fromCents(v)])),
    installments: Object.fromEntries(Object.entries(b.installments).map(([c, v]) => [c, fromCents(v)])),
    cards: b.cards.sort((x, y) => x.dueDate.localeCompare(y.dueDate)),
  }));
  const next = out.flatMap((b) => b.cards).filter((c) => c.status !== 'future').sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0] ?? null;
  return { months: out, next };
}

module.exports = {
  getOwned, overridesFor, debtOf, totalsByMonth, statementInfo, list, get, create, update, remove,
  listStatements, getStatement, setStatementDates, reassignStatements, upcoming,
};
