const { fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const { toNumber } = require('../utils/money');
const accountService = require('./accountService');
const cardService = require('./cardService');
const rateService = require('./rateService');

const round2 = (n) => Math.round(n * 100) / 100;

// Resumen del mes: patrimonio, ingresos, gastos por categoría, cuentas y tarjetas.
// Todo se convierte a la moneda principal del usuario.
async function monthly(prisma, user, month = monthOf(today())) {
  const base = user.baseCurrency;
  const { convert, missing } = await rateService.converter(prisma, user.id, base);

  const accounts = (await accountService.list(prisma, user.id))
    .filter((a) => !a.archived)
    .map((a) => ({ ...a, balanceBase: convert(a.balance, a.currency) }));
  const cards = (await cardService.list(prisma, user.id)).filter((c) => !c.archived);

  const rows = await prisma.transaction.findMany({
    where: {
      userId: user.id,
      kind: { in: ['expense', 'income'] },
      date: { gte: toDate(`${month}-01`), lte: toDate(lastDayOfMonth(month)) },
    },
    select: { kind: true, amount: true, currency: true, date: true, categoryId: true, category: { select: { name: true, color: true } } },
  });
  let income = 0;
  let expense = 0;
  const byCategory = new Map();
  for (const r of rows) {
    const v = convert(toNumber(r.amount), r.currency, fromDate(r.date));
    if (r.kind === 'income') {
      income += v;
      continue;
    }
    expense += v;
    const key = r.categoryId ?? 'none';
    const c = byCategory.get(key) ?? {
      categoryId: r.categoryId,
      name: r.category?.name ?? 'Sin categoría',
      color: r.category?.color ?? '#94a3b8',
      total: 0,
    };
    c.total += v;
    byCategory.set(key, c);
  }

  // Deuda de tarjetas: lo consumido menos reintegros y pagos, por moneda.
  const debt = {};
  const charges = await prisma.transaction.groupBy({
    by: ['kind', 'currency'],
    where: { userId: user.id, cardId: { not: null }, kind: { in: ['expense', 'income'] } },
    _sum: { amount: true },
  });
  for (const r of charges) debt[r.currency] = (debt[r.currency] ?? 0) + (r.kind === 'expense' ? 1 : -1) * toNumber(r._sum.amount);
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
    netWorth: round2(assets - cardDebt),
    income: round2(income),
    expense: round2(expense),
    byCategory: [...byCategory.values()].map((c) => ({ ...c, total: round2(c.total) })).sort((a, b) => b.total - a.total),
    accounts,
    cards,
    missingRates: [...missing],
  };
}

module.exports = { monthly };
