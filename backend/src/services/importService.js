const AppError = require('../utils/AppError');
const { toCents } = require('../utils/money');
const cardService = require('./cardService');
const transactionService = require('./transactionService');
const { categorize, keywordCategory, normalize } = require('./suggestionService');
const statementParser = require('./statementParser');
const { addMonthsToDate, monthOf, statementMonthFor, today } = require('../utils/dates');
const serialize = require('../utils/serialize');

// Importar un resumen de tarjeta: del texto (pegado o sacado del PDF en el
// navegador) se arma una vista previa con categoría sugerida y posibles
// duplicados, y lo que el usuario confirma se carga en el resumen elegido.
// Si no se elige tarjeta o resumen, se deducen del texto (nombre de la tarjeta
// y fecha de cierre, o la fecha del último consumo).

// Movimientos del resumen ya cargados, para marcar duplicados (mismo monto y moneda).
async function existingFor(prisma, card, statementMonth) {
  const rows = await prisma.transaction.findMany({
    where: { cardId: card.id, statementMonth, kind: { in: ['expense', 'income'] } },
    select: { id: true, description: true, amount: true, currency: true, date: true, kind: true, installmentNumber: true },
  });
  return rows.map((r) => ({ ...r, cents: toCents(r.amount), norm: normalize(r.description) }));
}

// Elige la tarjeta (la pedida, la que nombra el texto o la única) y el resumen.
async function target(prisma, userId, { cardId, statementMonth, text }) {
  const detected = { card: false, month: false };
  let card;
  if (cardId) {
    card = await cardService.getOwned(prisma, userId, cardId);
  } else {
    const cards = await prisma.card.findMany({ where: { userId, archived: false }, orderBy: { createdAt: 'asc' } });
    if (!cards.length) throw new AppError('Primero cargá una tarjeta', 400);
    card = statementParser.cardFor(text, cards);
    detected.card = Boolean(card);
    card ??= cards[0];
  }
  const overrides = await cardService.overridesFor(prisma, card.id);
  if (!statementMonth) {
    const closing = statementParser.closingDate(text);
    if (closing) {
      statementMonth = monthOf(closing);
    } else {
      // Sin fecha de cierre: el resumen donde cae el último consumo.
      const items = statementParser.parse(text, { statementMonth: monthOf(today()), currency: card.currency });
      const last = items.map((i) => i.date).filter((d) => d <= today()).sort().at(-1);
      statementMonth = last ? statementMonthFor(serialize.card(card), last, overrides) : null;
    }
    detected.month = Boolean(statementMonth);
    statementMonth ??= statementMonthFor(serialize.card(card), today(), overrides);
  }
  return { card, overrides, statementMonth, detected };
}

async function preview(prisma, userId, body) {
  const { card, overrides, statementMonth, detected } = await target(prisma, userId, body);
  const closingDate = overrides[statementMonth]?.closingDate;
  const raw = statementParser.parse(body.text, { statementMonth, currency: card.currency, closingDate });
  if (!raw.length) throw new AppError('No se encontraron consumos. Revisá que el texto tenga fecha, descripción y monto en cada línea.', 422);

  const [suggestions, keyword, existing] = await Promise.all([
    categorize(prisma, userId, raw.map((r) => r.description), 'expense'),
    keywordCategory(prisma, userId),
    existingFor(prisma, card, statementMonth),
  ]);
  const used = new Set();
  const items = raw.map((r, i) => {
    const s = suggestions[i];
    const cat = s
      ? { categoryId: s.categoryId, categoryName: s.categoryName, categoryParentName: s.categoryParentName, source: 'history' }
      : r.kind === 'expense' ? keyword(r.description) : null;
    // Posible duplicado: mismo monto y moneda en el mismo resumen (cada uno se usa una vez).
    const cents = toCents(r.amount);
    const kind = r.kind === 'refund' ? 'income' : 'expense';
    const dup = existing.find((e) => !used.has(e.id) && e.kind === kind && e.currency === r.currency && Math.abs(e.cents - cents) <= Math.max(100, cents * 0.01));
    if (dup) used.add(dup.id);
    return {
      line: i + 1,
      ...r,
      kind,
      categoryId: cat?.categoryId ?? null,
      categoryName: cat?.categoryName ?? null,
      categoryParentName: cat?.categoryParentName ?? null,
      categorySource: cat?.source ?? null,
      duplicateOf: dup ? { id: dup.id, description: dup.description, amount: Number(dup.amount) } : null,
    };
  });
  return {
    cardId: card.id,
    statementMonth,
    detected,
    // Cuántos movimientos tiene ya ese resumen.
    existing: existing.length,
    items,
  };
}

// --- Carga --------------------------------------------------------------------

async function commit(prisma, userId, { cardId, statementMonth, items }) {
  const card = await cardService.getOwned(prisma, userId, cardId);
  // Se revisa todo antes de cargar nada, para no dejar el resumen a medias.
  const catIds = [...new Set(items.map((it) => it.categoryId).filter(Boolean))];
  const cats = new Map((await prisma.category.findMany({ where: { userId, id: { in: catIds } }, select: { id: true, kind: true } })).map((c) => [c.id, c]));
  items.forEach((it, i) => {
    const row = `Renglón ${i + 1} (${it.description || 'sin descripción'})`;
    if (it.categoryId && !cats.has(it.categoryId)) throw new AppError(`${row}: la categoría no existe`, 400);
    if (it.categoryId && cats.get(it.categoryId).kind !== it.kind) throw new AppError(`${row}: la categoría no corresponde al tipo`, 400);
    if (it.installmentTotal > 1 && it.installmentNumber > it.installmentTotal) throw new AppError(`${row}: la cuota es mayor que la cantidad de cuotas`, 400);
  });

  // Si algo falla igual en el medio, se borra lo que se llegó a cargar.
  const ids = [];
  let created = 0;
  try {
    for (const it of items) {
      const base = {
        kind: it.kind,
        cardId: card.id,
        description: it.description,
        amount: it.amount,
        currency: it.currency,
        categoryId: it.categoryId || undefined,
        statementMonth,
      };
      if (it.kind === 'expense' && it.installmentTotal > 1 && it.installmentNumber >= 1) {
        // Compra en cuotas ya empezada: se cargan esta cuota y las que faltan, en los
        // resúmenes siguientes, con la fecha corrida un mes por cuota.
        const rows = await transactionService.create(prisma, userId, {
          ...base,
          date: addMonthsToDate(it.date, it.installmentNumber - 1),
          installments: it.installmentTotal,
          installmentFrom: it.installmentNumber,
          perInstallment: true,
        });
        ids.push(...rows.map((r) => r.id));
        created += rows.length;
      } else {
        const rows = await transactionService.create(prisma, userId, { ...base, date: it.date });
        ids.push(...rows.map((r) => r.id));
        created += rows.length;
      }
    }
  } catch (err) {
    if (ids.length) await prisma.transaction.deleteMany({ where: { userId, id: { in: ids } } });
    throw err;
  }
  return { created, statementMonth };
}

module.exports = { preview, commit };
