const AppError = require('../utils/AppError');
const { toCents } = require('../utils/money');
const { addMonthsToDate } = require('../utils/dates');
const cardService = require('./cardService');
const transactionService = require('./transactionService');
const { categorize, keywordCategory, normalize } = require('./suggestionService');
const statementParser = require('./statementParser');

// Importar un resumen de tarjeta: se lee (texto pegado o, con ANTHROPIC_API_KEY,
// un PDF o una foto), se arma una vista previa con categoría sugerida y posibles
// duplicados, y lo que el usuario confirma se carga en el resumen elegido.

const MODEL = 'claude-opus-5-5';


const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

async function prepare(prisma, userId, { cardId, statementMonth }) {
  const card = await cardService.getOwned(prisma, userId, cardId);
  const overrides = await cardService.overridesFor(prisma, card.id);
  return { card, overrides, statementMonth };
}

function parseText(card, statementMonth, overrides, text) {
  const closingDate = overrides[statementMonth]?.closingDate;
  return statementParser.parse(text, { statementMonth, currency: card.currency, closingDate });
}

// --- Lectura con Claude (PDF o foto) ----------------------------------------

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Fecha de la compra, YYYY-MM-DD' },
          description: { type: 'string' },
          amount: { type: 'number', description: 'Monto positivo de esta línea (de la cuota, si es en cuotas)' },
          currency: { type: 'string', enum: ['ARS', 'USD'] },
          kind: { type: 'string', enum: ['expense', 'refund'] },
          installmentNumber: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
          installmentTotal: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        },
        required: ['date', 'description', 'amount', 'currency', 'kind', 'installmentNumber', 'installmentTotal'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const SYSTEM = `Extraés los consumos de resúmenes de tarjetas de crédito argentinas.
Devolvé una línea por cada consumo, cuota, impuesto, cargo o devolución del período.
No incluyas pagos del titular ("SU PAGO", "PAGO EN PESOS"), saldos anteriores, totales, límites ni tasas.
Los montos en formato argentino usan punto para miles y coma para decimales (12.345,67 = 12345.67).
Si la línea está en la columna de dólares o dice USD/U$S, la moneda es USD; si no, ARS.
Para compras en cuotas ("C.03/06", "Cuota 3/6", "03/06") poné el número de cuota y el total, y el monto de esa cuota.
Las devoluciones, bonificaciones y montos negativos van con kind "refund" y monto positivo.
Si una línea no tiene fecha (impuestos, sellos, IVA), usá la fecha de cierre del resumen.
Limpiá la descripción: sin números de cupón ni de comprobante, pero con el nombre del comercio completo.`;

async function readWithClaude({ data, mediaType, statementMonth, closingDate }) {
  if (!aiEnabled()) throw new AppError('Para leer PDF o fotos hay que configurar ANTHROPIC_API_KEY en el servidor. Podés pegar el texto del resumen.', 400);
  const Anthropic = require('@anthropic-ai/sdk');
  const client = new Anthropic();
  const source = mediaType === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
    : { type: 'image', source: { type: 'base64', media_type: mediaType, data } };

  let message;
  try {
    // Con fallbacks "default", si el modelo rechaza el pedido lo retoma otro modelo.
    message = await client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ITEM_SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: [
          source,
          { type: 'text', text: `Resumen con cierre en ${statementMonth} (fecha de cierre ${closingDate}). Extraé los consumos.` },
        ],
      }],
    }).finalMessage();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new AppError('La ANTHROPIC_API_KEY del servidor no es válida', 502);
    if (err instanceof Anthropic.RateLimitError) throw new AppError('El servicio de lectura está saturado, probá en un rato', 503);
    if (err instanceof Anthropic.BadRequestError) throw new AppError('No se pudo leer el archivo (¿está dañado o es muy grande?)', 400);
    if (err instanceof Anthropic.APIError) throw new AppError(`Error al leer el resumen (${err.status ?? 'sin conexión'})`, 502);
    throw err;
  }
  if (message.stop_reason === 'refusal') throw new AppError('No se pudo leer este archivo', 422);
  if (message.stop_reason === 'max_tokens') throw new AppError('El resumen es demasiado largo para leerlo de una vez', 422);
  const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AppError('No se pudo interpretar la lectura del resumen', 502);
  }
  return parsed.items.filter((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.date) && i.amount > 0 && i.description);
}

// --- Vista previa -------------------------------------------------------------


// Movimientos del resumen ya cargados que coinciden con una línea (mismo monto y moneda).
async function existingFor(prisma, card, statementMonth) {
  const rows = await prisma.transaction.findMany({
    where: { cardId: card.id, statementMonth, kind: { in: ['expense', 'income'] } },
    select: { id: true, description: true, amount: true, currency: true, date: true, kind: true, installmentNumber: true },
  });
  return rows.map((r) => ({ ...r, cents: toCents(r.amount), norm: normalize(r.description) }));
}

async function preview(prisma, userId, body) {
  const { card, overrides, statementMonth } = await prepare(prisma, userId, body);
  const closingDate = overrides[statementMonth]?.closingDate ?? `${statementMonth}-${String(card.closingDay).padStart(2, '0')}`;
  const raw = body.text
    ? parseText(card, statementMonth, overrides, body.text)
    : await readWithClaude({ data: body.file, mediaType: body.mediaType, statementMonth, closingDate });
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
    aiEnabled: aiEnabled(),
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

function status() {
  return { aiEnabled: aiEnabled() };
}

module.exports = { preview, commit, status };
