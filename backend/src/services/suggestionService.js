const { fromDate } = require('../utils/dates');
const { toNumber } = require('../utils/money');

// Sugerencias a partir de lo ya cargado: al escribir una descripción se
// proponen las parecidas con su categoría, cuenta o tarjeta y monto habituales.
// También lo usa el importador de resúmenes para categorizar cada consumo.

// "MERPAGO*COTO SUC 123" -> "merpago coto suc"
function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Palabras que no ayudan a reconocer un comercio.
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'sa', 'srl', 'com', 'www', 'ar', 'suc', 'merpago', 'mercadopago', 'mp', 'dlo', 'pago', 'compra', 'cuota', 'c']);
const tokens = (s) => normalize(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

// Historial agrupado por descripción normalizada.
async function history(prisma, userId) {
  const rows = await prisma.transaction.findMany({
    where: { userId, kind: { in: ['expense', 'income'] }, description: { not: '' } },
    select: {
      description: true, kind: true, amount: true, currency: true, date: true,
      categoryId: true, accountId: true, cardId: true,
      category: { select: { name: true, parent: { select: { name: true } } } },
    },
    orderBy: { date: 'desc' },
    take: 5000,
  });
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.kind}|${normalize(r.description)}`;
    if (!normalize(r.description)) continue;
    let g = groups.get(key);
    if (!g) {
      g = {
        key: normalize(r.description),
        tokens: tokens(r.description),
        description: r.description,
        kind: r.kind,
        count: 0,
        lastDate: fromDate(r.date),
        lastAmount: toNumber(r.amount),
        currency: r.currency,
        accountId: r.accountId,
        cardId: r.cardId,
        categories: new Map(),
      };
      groups.set(key, g);
    }
    g.count++;
    if (r.categoryId) {
      const c = g.categories.get(r.categoryId) ?? {
        categoryId: r.categoryId,
        categoryName: r.category?.name,
        categoryParentName: r.category?.parent?.name ?? null,
        count: 0,
      };
      c.count++;
      g.categories.set(r.categoryId, c);
    }
  }
  return [...groups.values()].map((g) => {
    // La categoría que más se usó con esa descripción.
    const best = [...g.categories.values()].sort((a, b) => b.count - a.count)[0] ?? null;
    const { categories, ...rest } = g;
    return { ...rest, category: best };
  });
}

// Qué tan parecida es una descripción guardada a lo escrito (0 a 1).
function score(g, qNorm, qTokens) {
  if (!qNorm) return 0;
  if (g.key === qNorm) return 1;
  if (g.key.startsWith(qNorm)) return 0.9;
  if (g.key.includes(qNorm)) return 0.75;
  if (!qTokens.length || !g.tokens.length) return 0;
  // Palabras en común (una palabra empezada también cuenta).
  let hits = 0;
  for (const t of qTokens) if (g.tokens.some((w) => w === t || (t.length >= 3 && w.startsWith(t)))) hits++;
  return hits ? 0.6 * (hits / Math.max(qTokens.length, Math.min(g.tokens.length, 3))) : 0;
}

function rank(groups, q, kind) {
  const qNorm = normalize(q);
  const qTokens = tokens(q);
  return groups
    .filter((g) => !kind || g.kind === kind)
    .map((g) => ({ g, s: score(g, qNorm, qTokens) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.g.count - a.g.count || (b.g.lastDate > a.g.lastDate ? 1 : -1));
}

const present = ({ g, s }) => ({
  description: g.description,
  kind: g.kind,
  count: g.count,
  lastDate: g.lastDate,
  lastAmount: g.lastAmount,
  currency: g.currency,
  accountId: g.accountId,
  cardId: g.cardId,
  categoryId: g.category?.categoryId ?? null,
  categoryName: g.category?.categoryName ?? null,
  categoryParentName: g.category?.categoryParentName ?? null,
  score: Math.round(s * 100) / 100,
});

// Descripciones parecidas a lo escrito, para autocompletar.
async function suggest(prisma, userId, q, { kind, limit = 8 } = {}) {
  if (!normalize(q)) return [];
  return rank(await history(prisma, userId), q, kind).slice(0, limit).map(present);
}

// Categoría sugerida para varias descripciones a la vez (importador).
// Devuelve null si nada se parece lo suficiente o si lo parecido no tiene categoría.
async function categorize(prisma, userId, descriptions, kind = 'expense') {
  const groups = await history(prisma, userId);
  return descriptions.map((d) => {
    const best = rank(groups, d, kind).find((x) => x.g.category && x.s >= 0.5);
    return best ? present(best) : null;
  });
}

// Para la carga rápida: las categorías más usadas en los últimos 4 meses y el
// último medio de pago (cuenta o tarjeta) usado, de un tipo de movimiento.
async function quick(prisma, userId, kind = 'expense', now = new Date()) {
  const since = new Date(now);
  since.setUTCMonth(since.getUTCMonth() - 4);
  const counts = await prisma.transaction.groupBy({
    by: ['categoryId'],
    where: { userId, kind, categoryId: { not: null }, date: { gte: since }, category: { archived: false } },
    _count: { _all: true },
  });
  const top = counts.sort((a, b) => b._count._all - a._count._all).slice(0, 8);
  const cats = await prisma.category.findMany({
    where: { id: { in: top.map((c) => c.categoryId) } },
    select: { id: true, name: true, color: true, parent: { select: { name: true, color: true } } },
  });
  const byId = new Map(cats.map((c) => [c.id, c]));
  const last = await prisma.transaction.findFirst({
    where: { userId, kind },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    select: { accountId: true, cardId: true, currency: true },
  });
  return {
    categories: top.map((c) => {
      const cat = byId.get(c.categoryId);
      return {
        id: c.categoryId,
        name: cat.name,
        parentName: cat.parent?.name ?? null,
        color: cat.color ?? cat.parent?.color ?? null,
        count: c._count._all,
      };
    }),
    last: last ? { accountId: last.accountId, cardId: last.cardId, currency: last.currency } : null,
  };
}

module.exports = { suggest, categorize, quick, normalize, tokens };
