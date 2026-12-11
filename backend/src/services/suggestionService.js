const { fromDate } = require('../utils/dates');
const { toNumber } = require('../utils/money');
const categoryService = require('./categoryService');
const writeVersion = require('../utils/writeVersion');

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

// Historial agrupado por descripción normalizada. Se calcula en cada tecla
// mientras se escribe, así que se guarda por persona hasta que cambie algún
// movimiento o categoría (o pasen unos minutos).
const HISTORY_TTL = 5 * 60 * 1000;
const historyCache = new Map();

async function history(prisma, userId) {
  const hit = historyCache.get(userId);
  const version = writeVersion.current();
  if (hit && hit.version === version && Date.now() - hit.at < HISTORY_TTL) return hit.groups;
  const groups = await buildHistory(prisma, userId);
  if (historyCache.size > 200) historyCache.clear();
  historyCache.set(userId, { version, at: Date.now(), groups });
  return groups;
}

async function buildHistory(prisma, userId) {
  const rows = await prisma.transaction.findMany({
    where: { userId, kind: { in: ['expense', 'income'] }, adjustment: false, description: { not: '' } },
    select: {
      description: true, kind: true, amount: true, currency: true, date: true,
      categoryId: true, accountId: true, cardId: true, installmentGroup: true,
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
        points: [],
      };
      groups.set(key, g);
    }
    g.count++;
    // Precios pagados (sin cuotas), del más nuevo al más viejo.
    if (!r.installmentGroup) g.points.push({ date: fromDate(r.date), amount: toNumber(r.amount), currency: r.currency });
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

// Comercios conocidos, para sugerir categoría cuando todavía no hay historial.
// Cada regla lleva categorías candidatas, de la más específica a la más general:
// se usa la primera que exista entre las del usuario.
const KEYWORDS = [
  [/netflix|disney|hbo|max\.com|prime ?video|amazon prime|youtube|paramount|crunchyroll|star\+/i, ['Streaming', 'Suscripciones']],
  [/spotify|deezer|tidal|apple music/i, ['Música', 'Suscripciones']],
  [/apple\.com|icloud|google (one|storage)|chatgpt|openai|claude|anthropic|microsoft|adobe|dropbox|notion/i, ['Software', 'Suscripciones']],
  [/coto|carrefour|\bdia\b|jumbo|disco|\bvea\b|chango ?mas|la anonima|walmart|supermerc|maxiconsumo|vital|makro/i, ['Supermercado', 'Comida']],
  [/rappi|pedidos ?ya|delivery|mcdonald|burger king|mostaza/i, ['Delivery', 'Comida']],
  [/kiosco|almac[eé]n|maxikiosco|polirrubro/i, ['Kiosco y almacén', 'Comida']],
  [/restaurant|resto|parrilla|cafe|caf[eé]|bar\b|pizzer/i, ['Restaurantes', 'Comida']],
  [/\bypf\b|shell|axion|puma energy|combustible|nafta/i, ['Combustible', 'Transporte']],
  [/uber|cabify|didi|taxi/i, ['Taxi y Uber', 'Transporte']],
  [/sube|subte|tren|colectivo/i, ['Transporte público', 'Transporte']],
  [/peaje|autopista|ausol|aubasa|estacionamiento/i, ['Peajes y estacionamiento', 'Transporte']],
  [/farmac|farmacity/i, ['Farmacia', 'Salud']],
  [/osde|swiss medical|galeno|medif[eé]|omint|sancor salud/i, ['Prepaga', 'Salud']],
  [/gimnasio|megatlon|sportclub|smart ?fit/i, ['Gimnasio', 'Salud']],
  [/edenor|edesur|edelap|epec/i, ['Luz', 'Servicios']],
  [/metrogas|naturgy|camuzzi|litoral gas/i, ['Gas', 'Servicios']],
  [/aysa|aguas/i, ['Agua', 'Servicios']],
  [/telecentro|fibertel|\bflow\b|iplan/i, ['Internet', 'Servicios']],
  [/personal|movistar|claro|tuenti/i, ['Celular', 'Servicios']],
  [/\biva\b|impuesto|imp\.|percep|db\.?\s?rg|sellos/i, ['Impuestos', 'Impuestos y comisiones']],
  [/comision|mantenimiento de cuenta|cargo/i, ['Comisiones bancarias', 'Impuestos y comisiones']],
  [/intereses/i, ['Intereses', 'Impuestos y comisiones']],
  [/steam|playstation|xbox|nintendo|epic games/i, ['Juegos', 'Entretenimiento']],
  [/cine|hoyts|cinemark|ticketek|entrada|teatro/i, ['Salidas', 'Eventos', 'Entretenimiento']],
  [/zara|h&m|falabella|dexter|nike|adidas|grimoldi|kevingston|levi/i, ['Ropa', 'Ropa y cuidado personal']],
  [/perfumer|peluquer|barber/i, ['Peluquería y cosmética', 'Ropa y cuidado personal']],
  [/despegar|aerolineas|flybondi|jetsmart|latam|gol linhas/i, ['Pasajes', 'Viajes']],
  [/booking|airbnb|hotel/i, ['Alojamiento', 'Viajes']],
  [/fravega|frávega|garbarino|musimundo|easy|sodimac|ikea/i, ['Muebles y electro', 'Hogar']],
  [/veterinaria|pet ?shop|puppis/i, ['Veterinaria', 'Mascotas']],
];

// Devuelve una función que reconoce comercios conocidos y da la categoría del
// usuario que corresponde (o null).
async function keywordCategory(prisma, userId) {
  const cats = await categoryService.list(prisma, userId);
  const byName = new Map(cats.filter((c) => c.kind === 'expense').map((c) => [normalize(c.name), c]));
  return (description) => {
    for (const [re, names] of KEYWORDS) {
      if (!re.test(description)) continue;
      const c = names.map((n) => byName.get(normalize(n))).find(Boolean);
      if (c) return { categoryId: c.id, categoryName: c.name, categoryParentName: c.parentName ?? null, source: 'keyword' };
    }
    return null;
  };
}

// --- Cuánto subió ---------------------------------------------------------------

const DAY = 86400000;
const monthsBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY / 30.44;

// Compara el último precio pagado con uno de hace unos 6 meses (si no hay, de hace
// un año o de hace 3 meses), en la misma moneda. Null si no hay con qué comparar.
function priceCompare(points) {
  const last = points[0];
  if (!last) return null;
  const same = points.filter((p) => p.currency === last.currency);
  for (const [target, min, max] of [[6, 4.5, 8], [12, 10, 14], [3, 2, 4.5]]) {
    const cands = same.filter((p) => { const m = monthsBetween(p.date, last.date); return m >= min && m <= max; });
    if (!cands.length) continue;
    const then = cands.sort((a, b) => Math.abs(monthsBetween(a.date, last.date) - target) - Math.abs(monthsBetween(b.date, last.date) - target))[0];
    if (!then.amount) continue;
    return {
      currency: last.currency,
      last: { date: last.date, amount: last.amount },
      then: { date: then.date, amount: then.amount },
      months: Math.round(monthsBetween(then.date, last.date)),
      pct: Math.round(((last.amount - then.amount) / then.amount) * 1000) / 10,
    };
  }
  return null;
}

// Mientras se escribe la descripción: la categoría más probable (por lo cargado
// antes o, si no hay, por comercios conocidos) y el último precio pagado.
async function guess(prisma, userId, q, kind = 'expense') {
  if (!normalize(q)) return null;
  const groups = await history(prisma, userId);
  const ranked = rank(groups, q, kind);
  const withCat = ranked.find((x) => x.g.category && x.s >= 0.6);
  let category = withCat
    ? { categoryId: withCat.g.category.categoryId, categoryName: withCat.g.category.categoryName, categoryParentName: withCat.g.category.categoryParentName, source: 'history' }
    : null;
  if (!category && kind === 'expense') category = (await keywordCategory(prisma, userId))(q);
  // El precio solo si la descripción es prácticamente la misma.
  const same = ranked.find((x) => x.s >= 0.9);
  const price = same
    ? { description: same.g.description, count: same.g.count, last: same.g.points[0] ?? null, compare: kind === 'expense' ? priceCompare(same.g.points) : null }
    : null;
  if (!category && !price) return null;
  return { ...(category ?? { categoryId: null, categoryName: null, categoryParentName: null, source: null }), price };
}

// Gastos que se repiten y cuánto cambiaron de precio (para Reportes).
async function priceChanges(prisma, userId, now = new Date()) {
  const todayStr = fromDate(now);
  const groups = (await history(prisma, userId)).filter((g) => g.kind === 'expense');
  const out = [];
  for (const g of groups) {
    if (g.points.length < 3) continue;
    if (monthsBetween(g.points[0].date, todayStr) > 2.5) continue; // ya no se paga
    const c = priceCompare(g.points);
    if (!c) continue;
    // Último precio de cada mes, de los últimos 12, para el gráfico chico.
    const byMonth = new Map();
    for (const p of g.points) {
      if (p.currency !== c.currency || monthsBetween(p.date, todayStr) > 12) continue;
      const m = p.date.slice(0, 7);
      if (!byMonth.has(m)) byMonth.set(m, p.amount);
    }
    out.push({
      description: g.description,
      count: g.count,
      categoryId: g.category?.categoryId ?? null,
      categoryName: g.category?.categoryName ?? null,
      categoryParentName: g.category?.categoryParentName ?? null,
      ...c,
      series: [...byMonth.entries()].map(([month, amount]) => ({ month, amount })).reverse(),
    });
  }
  return out.sort((a, b) => b.pct - a.pct).slice(0, 30);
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
  // Lo último que cargó la persona (no las cuotas futuras ni lo que generan los
  // gastos fijos), para proponer la misma cuenta o tarjeta.
  const last = await prisma.transaction.findFirst({
    where: { userId, kind, recurringId: null, adjustment: false },
    orderBy: [{ createdAt: 'desc' }],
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

module.exports = { suggest, categorize, guess, priceCompare, priceChanges, keywordCategory, quick, normalize, tokens };
