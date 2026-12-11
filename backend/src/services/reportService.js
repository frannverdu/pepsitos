const { addMonths, fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const { toNumber } = require('../utils/money');
const rateService = require('./rateService');

const round2 = (n) => Math.round(n * 100) / 100;

// Reportes de evolución: ingresos y gastos de los últimos meses, gasto por
// categoría mes a mes y comparación del mes elegido contra el anterior y contra
// el promedio. Todo en la moneda principal.
async function evolution(prisma, user, { months = 12, month = monthOf(today()) } = {}) {
  const base = user.baseCurrency;
  const { convert, missing } = await rateService.converter(prisma, user.id, base);
  const first = addMonths(month, -(months - 1));
  const list = Array.from({ length: months }, (_, i) => addMonths(first, i));

  const rows = await prisma.transaction.findMany({
    where: {
      userId: user.id,
      kind: { in: ['expense', 'income'] },
      adjustment: false,
      date: { gte: toDate(`${first}-01`), lte: toDate(lastDayOfMonth(month)) },
    },
    select: {
      kind: true, amount: true, currency: true, date: true, categoryId: true,
      category: { select: { name: true, color: true, parentId: true, parent: { select: { name: true, color: true } } } },
    },
  });

  const totals = Object.fromEntries(list.map((m) => [m, { month: m, income: 0, expense: 0 }]));
  const cats = new Map();
  for (const r of rows) {
    const date = fromDate(r.date);
    const m = monthOf(date);
    const v = convert(toNumber(r.amount), r.currency, date);
    if (r.kind === 'income') {
      totals[m].income += v;
      continue;
    }
    totals[m].expense += v;
    const c = r.category;
    const id = c?.parentId ?? r.categoryId ?? 'none';
    const cat = cats.get(id) ?? {
      categoryId: id === 'none' ? null : id,
      name: c?.parent?.name ?? c?.name ?? 'Sin categoría',
      color: c?.parent?.color ?? c?.color ?? '#94a3b8',
      byMonth: Object.fromEntries(list.map((x) => [x, 0])),
      total: 0,
    };
    cat.byMonth[m] += v;
    cat.total += v;
    cats.set(id, cat);
  }

  const series = list.map((m) => {
    const t = totals[m];
    return { month: m, income: round2(t.income), expense: round2(t.expense), net: round2(t.income - t.expense) };
  });

  // Promedio de los meses anteriores al elegido que tuvieron movimientos.
  const prevMonths = series.slice(0, -1).filter((s) => s.income || s.expense);
  const avg = (key) => (prevMonths.length ? round2(prevMonths.reduce((s, x) => s + x[key], 0) / prevMonths.length) : 0);
  const prev = addMonths(month, -1);

  const categories = [...cats.values()]
    .map((c) => {
      const current = c.byMonth[month];
      const previous = c.byMonth[prev] ?? 0;
      const others = list.slice(0, -1).map((m) => c.byMonth[m]);
      const average = prevMonths.length ? others.reduce((s, x) => s + x, 0) / prevMonths.length : 0;
      return {
        categoryId: c.categoryId,
        name: c.name,
        color: c.color,
        total: round2(c.total),
        current: round2(current),
        previous: round2(previous),
        average: round2(average),
        diff: round2(current - previous),
        diffPct: previous ? round2(((current - previous) / previous) * 100) : null,
        byMonth: list.map((m) => round2(c.byMonth[m])),
      };
    })
    .sort((a, b) => b.total - a.total);

  const cur = series[series.length - 1];
  const before = series[series.length - 2] ?? { income: 0, expense: 0, net: 0 };
  return {
    baseCurrency: base,
    month,
    months: list,
    series,
    categories,
    current: cur,
    previous: before,
    average: { income: avg('income'), expense: avg('expense'), net: avg('net') },
    savingsRate: cur.income ? round2((cur.net / cur.income) * 100) : null,
    missingRates: [...missing],
  };
}

module.exports = { evolution };
