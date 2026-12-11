const AppError = require('../utils/AppError');
const { toNumber } = require('../utils/money');
const { addMonths, dayInMonth, fromDate, monthOf, toDate, today } = require('../utils/dates');
const accountService = require('./accountService');
const cardService = require('./cardService');
const categoryService = require('./categoryService');
const rateService = require('./rateService');

// Gastos e ingresos fijos (alquiler, sueldo, suscripciones). Los "automáticos" se
// cargan solos al llegar la fecha; los demás quedan pendientes hasta que se
// registran (con el monto real, si varía) o se saltean.

const INCLUDE = {
  account: { select: { name: true, currency: true } },
  card: { select: { name: true, currency: true } },
  category: { select: { name: true, color: true, parent: { select: { name: true, color: true } } } },
};

function serialize(r, now = today()) {
  const nextDate = fromDate(r.nextDate);
  return {
    id: r.id,
    kind: r.kind,
    description: r.description,
    amount: toNumber(r.amount),
    currency: r.currency,
    accountId: r.accountId,
    accountName: r.account?.name ?? null,
    // Moneda en la que se descuenta (la de la cuenta). Si es otra, se convierte al cargarlo.
    chargeCurrency: r.accountId ? r.account?.currency ?? r.currency : r.currency,
    cardId: r.cardId,
    cardName: r.card?.name ?? null,
    categoryId: r.categoryId,
    categoryName: r.category?.name ?? null,
    categoryParentName: r.category?.parent?.name ?? null,
    categoryColor: r.category?.color ?? r.category?.parent?.color ?? null,
    frequency: r.frequency,
    interval: r.interval,
    nextDate,
    endDate: fromDate(r.endDate),
    autoCreate: r.autoCreate,
    active: r.active,
    note: r.note,
    // Pendiente: no es automático y ya pasó (o es hoy) la fecha.
    due: r.active && !r.autoCreate && nextDate <= now,
  };
}

// Fecha siguiente según la frecuencia. Mensual y anual respetan el día original.
function advance(date, frequency, interval, anchorDay) {
  if (frequency === 'weekly') {
    const d = toDate(date);
    d.setUTCDate(d.getUTCDate() + 7 * interval);
    return fromDate(d);
  }
  const months = frequency === 'yearly' ? 12 * interval : interval;
  return dayInMonth(addMonths(monthOf(date), months), anchorDay ?? Number(date.slice(8, 10)));
}

// Un gasto fijo corre desde hoy para adelante: si la primera fecha ya pasó,
// se usa la siguiente que corresponda (no se cargan meses anteriores).
function fromToday(date, frequency = 'monthly', interval = 1, anchorDay = Number(date.slice(8, 10))) {
  const now = today();
  let d = date;
  for (let guard = 0; d < now && guard < 600; guard++) d = advance(d, frequency, interval, anchorDay);
  return d;
}

async function getOwned(prisma, userId, id) {
  const r = await prisma.recurring.findFirst({ where: { id, userId } });
  if (!r) throw new AppError('Gasto fijo no encontrado', 404);
  return r;
}

// Valida cuenta o tarjeta y categoría, y decide la moneda.
async function resolve(prisma, userId, d, current = {}) {
  const accountId = d.accountId !== undefined ? d.accountId : current.accountId;
  const cardId = d.cardId !== undefined ? d.cardId : current.cardId;
  if (Boolean(accountId) === Boolean(cardId)) throw new AppError('Elegí una cuenta o una tarjeta', 400);
  const out = { ...d, accountId: accountId || null, cardId: cardId || null };
  if (accountId) {
    // Puede tener un precio en otra moneda (ej. suscripción en dólares pagada
    // desde una cuenta en pesos): se convierte al cargar cada mes.
    const account = await accountService.getOwned(prisma, userId, accountId);
    out.currency = d.currency ?? (d.accountId !== undefined && d.accountId !== current.accountId ? account.currency : current.currency) ?? account.currency;
  } else {
    const card = await cardService.getOwned(prisma, userId, cardId);
    out.currency = d.currency ?? current.currency ?? card.currency;
    const kind = d.kind ?? current.kind;
    if (kind === 'income') throw new AppError('Un ingreso fijo tiene que ir a una cuenta', 400);
  }
  if (d.categoryId) {
    const c = await categoryService.getOwned(prisma, userId, d.categoryId);
    if (c.kind !== (d.kind ?? current.kind ?? 'expense')) throw new AppError('La categoría no corresponde al tipo', 400);
  } else if (d.categoryId === '') {
    out.categoryId = null;
  }
  return out;
}

async function list(prisma, userId) {
  await processDue(prisma, userId);
  const rows = await prisma.recurring.findMany({
    where: { userId },
    include: INCLUDE,
    orderBy: [{ active: 'desc' }, { nextDate: 'asc' }],
  });
  return rows.map((r) => serialize(r));
}

async function get(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  return serialize(await prisma.recurring.findUnique({ where: { id }, include: INCLUDE }));
}

async function create(prisma, userId, data) {
  const d = await resolve(prisma, userId, data);
  const first = d.nextDate ?? today();
  const nextDate = fromToday(first, d.frequency, d.interval);
  const r = await prisma.recurring.create({
    data: {
      ...d,
      userId,
      nextDate: toDate(nextDate),
      endDate: d.endDate ? toDate(d.endDate) : null,
      anchorDay: Number(first.slice(8, 10)),
      // Si la fecha de fin ya pasó, nace terminado.
      ...(d.endDate && nextDate > d.endDate ? { active: false } : {}),
      note: d.note || null,
    },
  });
  await processDue(prisma, userId);
  return get(prisma, userId, r.id);
}

async function update(prisma, userId, id, data) {
  const current = await getOwned(prisma, userId, id);
  const d = await resolve(prisma, userId, data, current);
  if (d.nextDate) {
    d.anchorDay = Number(d.nextDate.slice(8, 10));
    d.nextDate = toDate(fromToday(d.nextDate, d.frequency ?? current.frequency, d.interval ?? current.interval, d.anchorDay));
  }
  if (d.endDate !== undefined) d.endDate = d.endDate ? toDate(d.endDate) : null;
  if (d.note === '') d.note = null;
  await prisma.recurring.update({ where: { id }, data: d });
  await processDue(prisma, userId);
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.recurring.delete({ where: { id } });
}

// Corre la próxima fecha solo si nadie lo hizo antes (compara con la fecha leída).
// Así dos pedidos a la vez (el resumen y los avisos piden processDue juntos, o un
// doble toque en "Cargar") no cargan dos veces el mismo mes.
async function claim(prisma, r) {
  const next = advance(fromDate(r.nextDate), r.frequency, r.interval, r.anchorDay);
  const ended = Boolean(r.endDate && next > fromDate(r.endDate));
  const { count } = await prisma.recurring.updateMany({
    where: { id: r.id, nextDate: r.nextDate, active: true },
    data: { nextDate: toDate(next), active: !ended },
  });
  return count === 1;
}

// Carga el movimiento de una fecha y corre la próxima.
async function emit(prisma, r, overrides = {}) {
  // Se requiere acá para evitar la dependencia circular con transactionService.
  const transactionService = require('./transactionService');
  if (!(await claim(prisma, r))) throw new AppError('Ese gasto fijo ya se cargó', 409);
  const date = overrides.date ?? fromDate(r.nextDate);
  const restore = () => prisma.recurring.update({ where: { id: r.id }, data: { nextDate: r.nextDate, active: r.active } });
  let created;
  try {
    const price = overrides.amount ?? toNumber(r.amount);
    let amount = price;
    let original = {};
    if (r.accountId) {
      // Precio en otra moneda que la cuenta: se descuenta lo cobrado (lo que se
      // indicó al cargarlo, o convertido con el dólar MEP / tu cotización).
      const account = await accountService.getOwned(prisma, r.userId, r.accountId);
      if (account.currency !== r.currency) {
        const user = await prisma.user.findUnique({ where: { id: r.userId } });
        amount = overrides.charged ?? await rateService.exchange(prisma, user, price, r.currency, account.currency, date);
        if (!amount) throw new AppError(`Falta la cotización de ${r.currency} para cargar ${r.description}`, 400);
        original = { originalAmount: price, originalCurrency: r.currency };
      }
    }
    created = await transactionService.create(prisma, r.userId, {
      kind: r.kind,
      date,
      description: r.description,
      amount,
      ...original,
      currency: r.cardId ? r.currency : undefined,
      accountId: r.accountId ?? undefined,
      cardId: r.cardId ?? undefined,
      categoryId: r.categoryId ?? undefined,
      recurringId: r.id,
    });
  } catch (err) {
    // No se pudo cargar (por ejemplo, la categoría ya no es válida): la fecha vuelve atrás.
    await restore();
    throw err;
  }
  return created;
}

// Registra la ocurrencia pendiente (con monto o fecha distintos si hace falta).
async function register(prisma, userId, id, overrides = {}) {
  const r = await getOwned(prisma, userId, id);
  if (!r.active) throw new AppError('El gasto fijo está pausado o terminado', 400);
  return emit(prisma, r, overrides);
}

// Saltea la ocurrencia pendiente (ese mes no se pagó o no correspondía).
async function skip(prisma, userId, id) {
  const r = await getOwned(prisma, userId, id);
  if (!r.active) throw new AppError('El gasto fijo está pausado o terminado', 400);
  if (!(await claim(prisma, r))) throw new AppError('Ese gasto fijo ya se salteó o se cargó', 409);
  return get(prisma, userId, id);
}

// Carga lo automático que ya venció. Con userId solo ese usuario; sin, todos.
// Recupera también los meses atrasados (por ejemplo, si el servidor estuvo apagado).
async function processDue(prisma, userId, now = today()) {
  const where = { active: true, autoCreate: true, nextDate: { lte: toDate(now) } };
  if (userId) where.userId = userId;
  const due = await prisma.recurring.findMany({ where });
  let count = 0;
  for (let r of due) {
    for (let guard = 0; guard < 120 && r.active && fromDate(r.nextDate) <= now; guard++) {
      if (r.endDate && fromDate(r.nextDate) > fromDate(r.endDate)) {
        await prisma.recurring.update({ where: { id: r.id }, data: { active: false } });
        break;
      }
      try {
        await emit(prisma, r);
        count++;
      } catch (err) {
        // Otro pedido ya lo cargó: se sigue con lo que haya quedado.
        if (err.statusCode === 409) {
          // nada
        } else if (err.statusCode === 400) {
          // No se puede cargar solo (ej. falta la cotización): queda para después.
          break;
        } else throw err;
      }
      r = await prisma.recurring.findUnique({ where: { id: r.id } });
      if (!r) break;
    }
  }
  return count;
}

module.exports = { list, get, create, update, remove, register, skip, processDue, advance, serialize, INCLUDE };
