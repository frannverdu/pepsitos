const { addMonths, fromDate, monthOf, toDate, today } = require('../utils/dates');
const { toCents, toNumber } = require('../utils/money');
const rateService = require('./rateService');
const { normalize } = require('./suggestionService');

// Gastos para revisar: cosas que se salen de lo habitual, a partir del historial.
//   dup   : el mismo cobro dos veces en pocos días (mismo comercio, monto y medio)
//   price : un cargo que se repite todos los meses y subió (suscripciones, servicios)
//   cat   : una categoría con bastante más gasto que su promedio
//   big   : un gasto mucho más grande que lo normal en su categoría
// Cada aviso tiene una clave fija para poder descartarlo ("está bien").

const round2 = (n) => Math.round(n * 100) / 100;

const DUP_DAYS = 3;
const RECENT_DAYS = 45;
const PRICE_MIN_PCT = 5;
const CAT_FACTOR = 1.4;
const BIG_FACTOR = 3;

function addDays(date, n) {
  const d = toDate(date);
  d.setUTCDate(d.getUTCDate() + n);
  return fromDate(d);
}
const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const searchLink = (description) => `/movimientos?todos=1&q=${encodeURIComponent(description)}`;

// Cobros iguales en pocos días. No cuenta cuotas (cada una es de otro mes) ni
// los que generó el mismo gasto fijo.
function duplicates(rows, now) {
  const since = addDays(now, -RECENT_DAYS);
  const groups = new Map();
  for (const r of rows) {
    if (r.date < since || r.installmentGroup || !r.norm) continue;
    const key = [r.norm, r.cents, r.currency, r.cardId ?? r.accountId].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (daysBetween(a.date, b.date) > DUP_DAYS) continue;
      if (a.recurringId && a.recurringId === b.recurringId) continue;
      out.push({
        key: `dup:${a.id}:${b.id}`,
        kind: 'dup',
        level: 'warn',
        title: 'Posible cobro duplicado',
        detail: `${b.description}: dos cobros iguales ${a.date === b.date ? 'el mismo día' : `en ${daysBetween(a.date, b.date) + 1} días`}`,
        date: b.date,
        amounts: [{ currency: b.currency, amount: b.amount }],
        link: searchLink(b.description),
        transactionIds: [a.id, b.id],
      });
      i++; // Un cobro no se usa en dos pares.
    }
  }
  return out;
}

// Cargos de todos los meses que subieron: se compara el último con el anterior,
// siempre que los anteriores hayan sido parejos (para no saltar con gastos variables).
function priceIncreases(rows, now) {
  const since = addDays(now, -RECENT_DAYS);
  const groups = new Map();
  for (const r of rows) {
    if (r.installmentGroup || !r.norm) continue;
    const key = `${r.norm}|${r.currency}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    // Uno por mes: si hay más de uno en un mes no es un cargo mensual.
    const byMonth = new Map();
    for (const r of list) byMonth.set(monthOf(r.date), [...(byMonth.get(monthOf(r.date)) ?? []), r]);
    if ([...byMonth.values()].some((x) => x.length > 1) || byMonth.size < 3) continue;
    const last = list.at(-1);
    const prev = list.at(-2);
    const before = list.at(-3);
    if (last.date < since) continue;
    // Meses seguidos (o casi): no más de 2 meses entre cobros.
    if (daysBetween(prev.date, last.date) > 62 || daysBetween(before.date, prev.date) > 62) continue;
    // Los anteriores, parejos (±3%).
    if (Math.abs(prev.cents - before.cents) > Math.max(before.cents * 0.03, 100)) continue;
    const pct = ((last.cents - prev.cents) / prev.cents) * 100;
    if (pct < PRICE_MIN_PCT) continue;
    out.push({
      key: `price:${last.id}`,
      kind: 'price',
      level: 'info',
      title: `${last.description} subió ${Math.round(pct)}%`,
      detail: `de ${prev.currency} ${prev.amount.toLocaleString('es-AR')} a ${last.amount.toLocaleString('es-AR')}`,
      date: last.date,
      amounts: [{ currency: last.currency, amount: last.amount }],
      link: searchLink(last.description),
      transactionIds: [last.id],
    });
  }
  return out;
}

// Categorías (las de arriba) con mucho más gasto que el promedio de los 3 meses
// anteriores. Las que tienen presupuesto ya avisan por su cuenta.
function categories(rows, now, budgeted) {
  const month = monthOf(now);
  const prevMonths = [1, 2, 3].map((i) => addMonths(month, -i));
  const totals = new Map();
  const monthTotals = new Map();
  for (const r of rows) {
    const m = monthOf(r.date);
    if (m !== month && !prevMonths.includes(m)) continue;
    monthTotals.set(m, (monthTotals.get(m) ?? 0) + r.base);
    if (!r.topId) continue;
    const t = totals.get(r.topId) ?? { name: r.topName, byMonth: new Map() };
    t.byMonth.set(m, (t.byMonth.get(m) ?? 0) + r.base);
    totals.set(r.topId, t);
  }
  const withData = prevMonths.filter((m) => monthTotals.get(m));
  if (withData.length < 2) return [];
  const avgTotal = withData.reduce((s, m) => s + monthTotals.get(m), 0) / withData.length;
  const out = [];
  for (const [id, t] of totals) {
    if (budgeted.has(id)) continue;
    const current = t.byMonth.get(month) ?? 0;
    const avg = withData.reduce((s, m) => s + (t.byMonth.get(m) ?? 0), 0) / withData.length;
    if (avg <= 0 || current < avg * CAT_FACTOR) continue;
    // Que la diferencia pese algo en el total del mes (5% del gasto promedio).
    if (current - avg < avgTotal * 0.05) continue;
    out.push({
      key: `cat:${id}:${month}`,
      kind: 'cat',
      level: 'info',
      title: `Más gasto en ${t.name}`,
      detail: `${Math.round(((current - avg) / avg) * 100)}% más que tu promedio de los últimos meses`,
      date: now,
      amounts: [],
      base: { current: round2(current), average: round2(avg) },
      link: `/movimientos?categoria=${id}`,
    });
  }
  return out;
}

// Un gasto mucho más grande que los habituales de su categoría (al menos 6 previos).
function bigOnes(rows, now) {
  const since = addDays(now, -30);
  const byCat = new Map();
  for (const r of rows) {
    if (!r.categoryId) continue;
    if (!byCat.has(r.categoryId)) byCat.set(r.categoryId, []);
    byCat.get(r.categoryId).push(r);
  }
  const out = [];
  for (const list of byCat.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    // Los previos (de días anteriores, sin cuotas) se van juntando al recorrer
    // la lista ordenada, en vez de filtrarla entera para cada gasto.
    const prior = [];
    let max = -Infinity;
    let j = 0;
    for (const r of list) {
      for (; j < list.length && list[j].date < r.date; j++) {
        if (list[j].installmentGroup) continue;
        prior.push(list[j].base);
        max = Math.max(max, list[j].base);
      }
      if (r.date < since || r.installmentGroup) continue;
      if (prior.length < 6) continue;
      const med = median(prior);
      if (med <= 0 || r.base < med * BIG_FACTOR || r.base <= max) continue;
      out.push({
        key: `big:${r.id}`,
        kind: 'big',
        level: 'info',
        title: 'Gasto fuera de lo normal',
        detail: `${r.description || r.categoryName}: ${Math.round(r.base / med)} veces lo habitual en ${r.categoryName}`,
        date: r.date,
        amounts: [{ currency: r.currency, amount: r.amount }],
        link: searchLink(r.description),
        transactionIds: [r.id],
        topId: r.topId,
      });
    }
  }
  return out;
}

async function detect(prisma, user, { now = today(), budgeted } = {}) {
  const { convert } = await rateService.converter(prisma, user.id, user.baseCurrency);
  const from = `${addMonths(monthOf(now), -12)}-01`;
  // Las categorías se traen aparte (son pocas): unir cada movimiento con la
  // suya desde la base es bastante más lento con muchos movimientos.
  const [raw, catList] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId: user.id, kind: 'expense', adjustment: false, date: { gte: toDate(from), lte: toDate(now) } },
      select: {
        id: true, date: true, description: true, amount: true, currency: true, accountId: true, cardId: true,
        categoryId: true, installmentGroup: true, recurringId: true,
      },
    }),
    prisma.category.findMany({ where: { userId: user.id }, select: { id: true, name: true, parentId: true } }),
  ]);
  const catById = new Map(catList.map((c) => [c.id, c]));
  const rows = raw.map((r) => {
    const date = fromDate(r.date);
    const amount = toNumber(r.amount);
    const own = r.categoryId ? catById.get(r.categoryId) : null;
    const parent = own?.parentId ? catById.get(own.parentId) : null;
    return {
      ...r,
      date,
      amount,
      cents: toCents(r.amount),
      base: convert(amount, r.currency, date),
      norm: normalize(r.description),
      categoryName: own?.name ?? 'Sin categoría',
      topId: own?.parentId ?? r.categoryId,
      topName: parent?.name ?? own?.name,
    };
  });
  if (!budgeted) {
    budgeted = new Set((await prisma.budget.findMany({ where: { userId: user.id }, select: { categoryId: true } })).map((b) => b.categoryId));
  }
  const big = bigOnes(rows, now);
  // Si la suba de una categoría se explica por un gasto fuera de lo normal, alcanza con ese aviso.
  const bigCats = new Set(big.filter((b) => monthOf(b.date) === monthOf(now)).map((b) => b.topId));
  const cats = categories(rows, now, budgeted).filter((c) => !bigCats.has(c.key.split(':')[1]));
  const all = [...duplicates(rows, now), ...priceIncreases(rows, now), ...cats, ...big.map(({ topId, ...b }) => b)];
  // Un mismo gasto no aparece dos veces (duplicado y fuera de lo normal, por ejemplo).
  const seen = new Set();
  return all.filter((a) => {
    const ids = a.transactionIds ?? [];
    if (ids.some((id) => seen.has(id))) return false;
    ids.forEach((id) => seen.add(id));
    return true;
  });
}

module.exports = { detect };
