const { fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const { toNumber } = require('../utils/money');
const accountService = require('./accountService');
const cardService = require('./cardService');
const rateService = require('./rateService');
const loanService = require('./loanService');
const attachCategories = require('../utils/attachCategories');

const round2 = (n) => Math.round(n * 100) / 100;

async function loanTotals(prisma, userId, convert) {
  const { totals } = await loanService.list(prisma, userId);
  const sum = (list) => round2(list.reduce((s, t) => s + convert(t.amount, t.currency), 0));
  return { owedToMe: sum(totals.owedToMe), iOwe: sum(totals.iOwe) };
}

// Se agrupa por la categoría de arriba, con el detalle por subcategoría.
function addToCategory(map, r, v) {
  const cat = r.category;
  const topId = cat?.parentId ?? r.categoryId ?? 'none';
  const top = map.get(topId) ?? {
    categoryId: cat?.parentId ?? r.categoryId,
    name: cat?.parent?.name ?? cat?.name ?? 'Sin categoría',
    color: cat?.parent?.color ?? cat?.color ?? '#94a3b8',
    total: 0,
    children: new Map(),
  };
  top.total += v;
  const subKey = r.categoryId ?? 'none';
  const sub = top.children.get(subKey) ?? {
    categoryId: r.categoryId,
    name: cat?.parentId ? cat.name : 'General',
    total: 0,
  };
  sub.total += v;
  top.children.set(subKey, sub);
  map.set(topId, top);
}

const categoryList = (map) => [...map.values()]
  .map((c) => ({
    ...c,
    total: round2(c.total),
    children: [...c.children.values()].map((x) => ({ ...x, total: round2(x.total) })).sort((a, b) => b.total - a.total),
  }))
  .sort((a, b) => b.total - a.total);

// Resumen del mes: patrimonio, ingresos, gastos por categoría, cuentas y tarjetas.
// Todo se convierte a la moneda principal del usuario.
async function monthly(prisma, user, month = monthOf(today())) {
  // Primero se cargan los gastos fijos automáticos que ya vencieron.
  await require('./recurringService').processDue(prisma, user.id);
  const base = user.baseCurrency;
  const { convert, missing } = await rateService.converter(prisma, user.id, base);

  const accounts = (await accountService.list(prisma, user.id))
    .filter((a) => !a.archived)
    .map((a) => ({ ...a, balanceBase: convert(a.balance, a.currency) }));
  const cards = (await cardService.list(prisma, user.id)).filter((c) => !c.archived);

  const rows = await attachCategories(prisma, user.id, await prisma.transaction.findMany({
    where: {
      userId: user.id,
      kind: { in: ['expense', 'income'] },
      adjustment: false,
      date: { gte: toDate(`${month}-01`), lte: toDate(lastDayOfMonth(month)) },
    },
    select: {
      kind: true, amount: true, currency: true, date: true, categoryId: true, cardId: true,
    },
  }));
  let income = 0;
  let expense = 0;
  const byCategory = new Map();
  const incomeByCategory = new Map();
  for (const r of rows) {
    const v = convert(toNumber(r.amount), r.currency, fromDate(r.date));
    // Una devolución en la tarjeta no es un ingreso: baja el gasto del mes.
    if (r.kind === 'income' && r.cardId) {
      expense -= v;
      continue;
    }
    if (r.kind === 'income') {
      income += v;
      addToCategory(incomeByCategory, r, v);
      continue;
    }
    expense += v;
    addToCategory(byCategory, r, v);
  }

  // Deuda de tarjetas: lo consumido menos reintegros y pagos, por moneda (lo comprado
  // en dólares se debe en dólares, ver cardService.debtOf).
  const debt = {};
  const charges = await prisma.transaction.groupBy({
    by: ['kind', 'currency', 'originalCurrency'],
    where: { userId: user.id, cardId: { not: null }, kind: { in: ['expense', 'income'] } },
    _sum: { amount: true, originalAmount: true },
  });
  for (const r of charges) {
    const owed = cardService.debtOf(r.currency, r._sum.amount, r.originalCurrency, r._sum.originalAmount);
    debt[owed.currency] = (debt[owed.currency] ?? 0) + (r.kind === 'expense' ? 1 : -1) * toNumber(owed.amount);
  }
  const payments = await prisma.transaction.groupBy({
    by: ['toCurrency'],
    where: { userId: user.id, kind: 'card_payment' },
    _sum: { toAmount: true },
  });
  for (const r of payments) debt[r.toCurrency] = (debt[r.toCurrency] ?? 0) - toNumber(r._sum.toAmount);
  const cardDebt = Object.entries(debt).reduce((s, [cur, v]) => s + convert(v, cur), 0);

  const assets = accounts.reduce((s, a) => s + a.balanceBase, 0);
  return {
    month,
    baseCurrency: base,
    assets: round2(assets),
    cardDebt: round2(cardDebt),
    // Saldo = lo que hay en las cuentas. Lo que se debe de tarjetas va aparte
    // (cardDebt) y no se resta; el patrimonio se ve solo en su pantalla.
    netWorth: round2(assets),
    // Préstamos pendientes, en moneda principal: lo que te deben y lo que debés.
    loans: await loanTotals(prisma, user.id, convert),
    income: round2(income),
    expense: round2(expense),
    byCategory: categoryList(byCategory),
    // Ingresos con la misma forma que byCategory.
    incomeByCategory: categoryList(incomeByCategory),
    accounts,
    cards,
    missingRates: [...missing],
  };
}

module.exports = { monthly };
