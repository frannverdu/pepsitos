const { addMonths, fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const { toNumber } = require('../utils/money');
const rateService = require('./rateService');
const budgetService = require('./budgetService');
const attachCategories = require('../utils/attachCategories');

const round2 = (n) => Math.round(n * 100) / 100;
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

// "Tu mes": estadísticas y logros de un mes, en la moneda principal.
async function month(prisma, user, { month: ym = monthOf(today()), now = today() } = {}) {
  const base = user.baseCurrency;
  const { convert, missing } = await rateService.converter(prisma, user.id, base);
  const prev = addMonths(ym, -1);
  const first = `${ym}-01`;
  const last = lastDayOfMonth(ym);
  const isCurrent = ym === monthOf(now);
  // Días que cuentan: el mes entero, o hasta hoy si es el mes en curso.
  const lastCounted = isCurrent ? now : last;
  const days = Number(lastCounted.slice(8, 10));

  const rows = await attachCategories(prisma, user.id, await prisma.transaction.findMany({
    where: { userId: user.id, kind: { in: ['expense', 'income'] }, adjustment: false, date: { gte: toDate(`${prev}-01`), lte: toDate(last) } },
    select: {
      kind: true, amount: true, currency: true, date: true, description: true, categoryId: true, cardId: true,
      installmentNumber: true, installmentTotal: true,
    },
    orderBy: { date: 'asc' },
  }));

  const t = { income: 0, expense: 0, prevIncome: 0, prevExpense: 0 };
  const cats = new Map();
  const places = new Map();
  const weekdays = Array(7).fill(0);
  const spendDays = new Set();
  const loggedDays = new Set();
  let biggest = null;
  let count = 0;
  let usd = 0;
  const installments = { count: 0, total: 0 };

  for (const r of rows) {
    const date = fromDate(r.date);
    const amount = toNumber(r.amount);
    const v = convert(amount, r.currency, date);
    // Una devolución en la tarjeta no es un ingreso: baja el gasto del mes.
    const refund = r.kind === 'income' && Boolean(r.cardId);
    if (monthOf(date) === prev) {
      if (refund) t.prevExpense -= v;
      else if (r.kind === 'income') t.prevIncome += v;
      else t.prevExpense += v;
      continue;
    }
    loggedDays.add(date);
    if (refund) {
      t.expense -= v;
      continue;
    }
    if (r.kind === 'income') {
      t.income += v;
      continue;
    }
    t.expense += v;
    count += 1;
    spendDays.add(date);
    if (r.currency === 'USD') usd += amount;
    weekdays[new Date(`${date}T12:00:00Z`).getUTCDay()] += v;

    const c = r.category;
    const id = c?.parentId ?? r.categoryId ?? 'none';
    const cat = cats.get(id) ?? {
      id: id === 'none' ? null : id,
      name: c?.parent?.name ?? c?.name ?? 'Sin categoría',
      color: c?.parent?.color ?? c?.color ?? '#94a3b8',
      emoji: c?.parent?.emoji ?? c?.emoji ?? null,
      total: 0,
    };
    cat.total += v;
    cats.set(id, cat);

    if (r.installmentTotal > 1) {
      // Compras nuevas en cuotas: la primera cuota cae en este mes.
      if (r.installmentNumber === 1) {
        installments.count += 1;
        installments.total += v * r.installmentTotal;
      }
    } else if (!biggest || v > biggest.amount) {
      biggest = { description: r.description || cat.name, amount: round2(v), date, category: cat.name, color: cat.color, emoji: c?.emoji ?? cat.emoji };
    }

    if (r.description) {
      const key = norm(r.description);
      const p = places.get(key) ?? { description: r.description, count: 0, total: 0 };
      p.count += 1;
      p.total += v;
      places.set(key, p);
    }
  }

  const categories = [...cats.values()]
    .sort((a, b) => b.total - a.total)
    .map((c) => ({ ...c, total: round2(c.total), pct: t.expense ? Math.round((c.total / t.expense) * 100) : 0 }));
  const topPlace = [...places.values()].filter((p) => p.count > 1).sort((a, b) => b.count - a.count || b.total - a.total)[0] ?? null;
  const busiest = weekdays.some(Boolean) ? weekdays.indexOf(Math.max(...weekdays)) : null;

  const net = t.income - t.expense;
  const savingsRate = t.income ? round2((net / t.income) * 100) : null;
  const vsPrev = t.prevExpense ? round2(((t.expense - t.prevExpense) / t.prevExpense) * 100) : null;
  const noSpendDays = Math.max(0, days - [...spendDays].filter((d) => d <= lastCounted).length);

  // Presupuestos y metas del mes.
  const budgets = await budgetService.list(prisma, user, { month: ym, now });
  const budgetItems = budgets.items ?? [];
  const budgetsOk = budgetItems.filter((b) => b.status !== 'over').length;
  const contributions = await prisma.goalContribution.findMany({
    where: { goal: { userId: user.id }, date: { gte: toDate(first), lte: toDate(last) }, amount: { gt: 0 } },
    select: { amount: true, date: true, goal: { select: { currency: true } } },
  });
  const saved = contributions.reduce((s, c) => s + convert(toNumber(c.amount), c.goal.currency, fromDate(c.date)), 0);

  const hasData = count > 0 || t.income > 0;
  const A = (id, title, detail, unlocked, icon) => ({ id, title, detail, unlocked: hasData && unlocked, icon });
  const achievements = [
    A('saver', 'Ahorrista', 'Guardaste al menos el 20% de lo que entró', savingsRate !== null && savingsRate >= 20, 'pi pi-wallet'),
    A('green', 'En verde', 'Entró más de lo que salió', t.income > 0 && net > 0, 'pi pi-thumbs-up'),
    A('calm', 'Mes tranqui', 'Gastaste menos que el mes anterior', vsPrev !== null && vsPrev < 0, 'pi pi-arrow-down'),
    A('budget', 'Dentro del presupuesto', 'No te pasaste en ningún presupuesto', budgetItems.length > 0 && budgetsOk === budgetItems.length, 'pi pi-chart-bar'),
    A('steady', 'Constancia', 'Anotaste movimientos en 15 días o más', loggedDays.size >= 15, 'pi pi-calendar'),
    A('free', 'Días libres', 'Pasaste 5 días o más sin gastar', noSpendDays >= 5, 'pi pi-sun'),
    A('noinst', 'Sin cuotas nuevas', 'No sumaste compras en cuotas', installments.count === 0, 'pi pi-credit-card'),
    A('goal', 'Paso a paso', 'Le pusiste plata a una meta', saved > 0, 'pi pi-flag'),
  ];

  return {
    month: ym,
    baseCurrency: base,
    isCurrent,
    hasData,
    days,
    income: round2(t.income),
    expense: round2(t.expense),
    net: round2(net),
    savingsRate,
    previous: { income: round2(t.prevIncome), expense: round2(t.prevExpense) },
    vsPrev,
    count,
    perDay: days ? round2(t.expense / days) : 0,
    noSpendDays,
    loggedDays: loggedDays.size,
    biggest,
    topPlace: topPlace && { ...topPlace, total: round2(topPlace.total) },
    categories: categories.slice(0, 5),
    weekdays: weekdays.map((v, i) => ({ day: WEEKDAYS[i], total: round2(v) })),
    busiestDay: busiest === null ? null : WEEKDAYS[busiest],
    installments: { count: installments.count, total: round2(installments.total) },
    usdSpent: round2(usd),
    budgets: { total: budgetItems.length, ok: budgetsOk },
    savedInGoals: round2(saved),
    achievements,
    unlocked: achievements.filter((a) => a.unlocked).length,
    missingRates: [...missing],
  };
}

module.exports = { month };
