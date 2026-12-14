const { randomUUID } = require('node:crypto');
const AppError = require('../utils/AppError');
const { splitInstallments } = require('../utils/money');
const {
  addMonths, addMonthsToDate, lastDayOfMonth, statementMonthFor, toDate, today,
} = require('../utils/dates');
const serialize = require('../utils/serialize');
const accountService = require('./accountService');
const cardService = require('./cardService');
const categoryService = require('./categoryService');

async function getOwned(prisma, userId, id) {
  const t = await prisma.transaction.findFirst({ where: { id, userId } });
  if (!t) throw new AppError('Movimiento no encontrado', 404);
  return t;
}

async function list(prisma, userId, f) {
  const where = { userId };
  const date = {};
  if (f.month) {
    date.gte = toDate(`${f.month}-01`);
    date.lte = toDate(lastDayOfMonth(f.month));
  }
  if (f.from) date.gte = toDate(f.from);
  if (f.to) date.lte = toDate(f.to);
  if (Object.keys(date).length) where.date = date;
  if (f.accountId) where.OR = [{ accountId: f.accountId }, { toAccountId: f.accountId }];
  if (f.cardId) where.cardId = f.cardId;
  if (f.categoryId === 'none') {
    // "Sin categoría": gastos e ingresos que no tienen, sin transferencias ni ajustes.
    where.categoryId = null;
    where.adjustment = false;
    if (!f.kind) where.kind = { in: ['expense', 'income'] };
  } else if (f.categoryId) {
    // Una categoría incluye sus subcategorías.
    const subs = await prisma.category.findMany({ where: { parentId: f.categoryId, userId }, select: { id: true } });
    where.categoryId = { in: [f.categoryId, ...subs.map((c) => c.id)] };
  }
  if (f.kind) where.kind = f.kind;
  if (f.q) {
    // Busca en la descripción, la nota, la categoría (o la de arriba) y el monto.
    const text = [
      { description: { contains: f.q } },
      { note: { contains: f.q } },
      { category: { name: { contains: f.q } } },
      { category: { parent: { name: { contains: f.q } } } },
    ];
    const n = Number(f.q.replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(n) && n > 0) text.push({ amount: n });
    where.AND = [{ OR: text }];
  }
  const rows = await prisma.transaction.findMany({
    where,
    include: serialize.TX_INCLUDE,
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 2000,
  });
  return rows.map(serialize.transaction);
}

async function checkCategory(prisma, userId, categoryId, kind) {
  if (!categoryId) return null;
  const c = await categoryService.getOwned(prisma, userId, categoryId);
  if (c.kind !== kind) throw new AppError('La categoría no corresponde al tipo de movimiento', 400);
  return c.id;
}

// Crea un movimiento. Una compra en cuotas crea una fila por cuota.
async function create(prisma, userId, b) {
  const base = {
    userId,
    kind: b.kind,
    date: b.date ?? today(),
    description: b.description ?? '',
    amount: b.amount,
    note: b.note || null,
    // Solo desde el backend (gastos recurrentes), no viene de la API.
    ...(b.recurringId ? { recurringId: b.recurringId } : {}),
  };

  if (b.kind === 'expense' || b.kind === 'income') {
    if (Boolean(b.accountId) === Boolean(b.cardId)) throw new AppError('Elegí una cuenta o una tarjeta', 400);
    base.categoryId = b.adjustment ? null : await checkCategory(prisma, userId, b.categoryId, b.kind);
    if (b.adjustment) {
      if ((b.installments ?? 1) > 1) throw new AppError('Un ajuste no va en cuotas', 400);
      base.adjustment = true;
    }

    // Precio en otra moneda cobrado en la de la cuenta o tarjeta (ej. US$ 10 pagados en pesos).
    const original = (charged) => {
      if (!b.originalCurrency) return {};
      if (b.originalCurrency === charged) throw new AppError('La moneda del precio tiene que ser distinta de la que se cobra', 400);
      if (!b.originalAmount) throw new AppError(`Falta el precio en ${b.originalCurrency}`, 400);
      return { originalAmount: b.originalAmount, originalCurrency: b.originalCurrency };
    };

    if (b.accountId) {
      const account = await accountService.getOwned(prisma, userId, b.accountId);
      return insert(prisma, [{ ...base, accountId: account.id, currency: account.currency, ...original(account.currency) }]);
    }

    const card = await cardService.getOwned(prisma, userId, b.cardId);
    const n = b.installments ?? 1;
    if (n > 1 && b.kind !== 'expense') throw new AppError('Solo las compras pueden ir en cuotas', 400);
    const from = b.installmentFrom ?? 1;
    if (from > n) throw new AppError('La cuota inicial no puede ser mayor que la cantidad de cuotas', 400);
    const first = b.statementMonth ?? statementMonthFor(card, base.date, await cardService.overridesFor(prisma, card.id));
    const charged = b.currency ?? card.currency;
    const orig = original(charged);
    const common = { ...base, cardId: card.id, currency: charged, ...orig };
    if (n === 1) return insert(prisma, [{ ...common, statementMonth: first }]);

    // `amount` es el total de la compra y se reparte en n cuotas, una por mes; con
    // perInstallment es el valor de cada cuota. Con installmentFrom (compras ya
    // empezadas, como las de un resumen importado) se crean solo las que faltan:
    // la cuota `from` va en `first` y las siguientes en los meses que siguen.
    const group = randomUUID();
    const amounts = b.perInstallment ? Array(n).fill(b.amount) : splitInstallments(b.amount, n);
    const origAmounts = orig.originalAmount && (b.perInstallment ? Array(n).fill(orig.originalAmount) : splitInstallments(orig.originalAmount, n));
    const rows = [];
    for (let k = from; k <= n; k++) {
      const i = k - from;
      rows.push({
        ...common,
        amount: amounts[k - 1],
        ...(origAmounts ? { originalAmount: origAmounts[k - 1] } : {}),
        date: addMonthsToDate(base.date, i),
        statementMonth: addMonths(first, i),
        installmentGroup: group,
        installmentNumber: k,
        installmentTotal: n,
      });
    }
    return insert(prisma, rows);
  }

  if (b.kind === 'transfer') {
    if (!b.accountId || !b.toAccountId) throw new AppError('Elegí la cuenta de origen y la de destino', 400);
    if (b.accountId === b.toAccountId) throw new AppError('Las cuentas tienen que ser distintas', 400);
    const from = await accountService.getOwned(prisma, userId, b.accountId);
    const to = await accountService.getOwned(prisma, userId, b.toAccountId);
    const toAmount = from.currency === to.currency ? b.amount : b.toAmount;
    if (!toAmount) throw new AppError(`Falta el monto recibido en ${to.currency}`, 400);
    return insert(prisma, [{
      ...base, accountId: from.id, currency: from.currency, toAccountId: to.id, toAmount, toCurrency: to.currency,
    }]);
  }

  // card_payment
  if (!b.accountId || !b.cardId) throw new AppError('Elegí la cuenta y la tarjeta', 400);
  if (!b.statementMonth) throw new AppError('Elegí el resumen que se paga', 400);
  const from = await accountService.getOwned(prisma, userId, b.accountId);
  const card = await cardService.getOwned(prisma, userId, b.cardId);
  const toCurrency = b.toCurrency ?? card.currency;
  const toAmount = toCurrency === from.currency ? b.amount : b.toAmount;
  if (!toAmount) throw new AppError(`Falta el monto acreditado en ${toCurrency}`, 400);
  return insert(prisma, [{
    ...base,
    description: base.description || `Pago ${card.name}`,
    accountId: from.id,
    currency: from.currency,
    cardId: card.id,
    toAmount,
    toCurrency,
    statementMonth: b.statementMonth,
  }]);
}

// Con pedidos a la vez MySQL a veces corta una de las dos transacciones por
// bloqueo (P2034); se reintenta, porque no se llegó a guardar nada.
async function insert(prisma, rows, tries = 3) {
  try {
    const created = await prisma.$transaction(rows.map((r) => prisma.transaction.create({
      data: { ...r, date: toDate(r.date) },
      include: serialize.TX_INCLUDE,
    })));
    return created.map(serialize.transaction);
  } catch (err) {
    if (err.code !== 'P2034' || tries <= 1) throw err;
    await new Promise((ok) => setTimeout(ok, 20 + Math.random() * 60));
    return insert(prisma, rows, tries - 1);
  }
}

// Edita un movimiento. Con scope "group" la descripción, la categoría y la nota
// se aplican a todas las cuotas de la compra.
// Lo que sale de un préstamo se cambia desde Préstamos, para no descuadrar el saldo.
function checkNotLoan(t) {
  if (t.loanId) throw new AppError('Este movimiento es de un préstamo: cambialo desde Préstamos', 400);
}

async function update(prisma, userId, id, data, scope = 'one') {
  const t = await getOwned(prisma, userId, id);
  checkNotLoan(t);
  const f = { ...data };
  if (f.categoryId !== undefined) {
    f.categoryId = await checkCategory(prisma, userId, f.categoryId, t.kind === 'income' ? 'income' : 'expense');
  }
  if (f.adjustment !== undefined) {
    if (t.kind !== 'expense' && t.kind !== 'income') delete f.adjustment;
    else if (f.adjustment && t.installmentGroup) throw new AppError('Una compra en cuotas no puede ser un ajuste', 400);
    else if (f.adjustment) f.categoryId = null;
  }
  if (f.note === '') f.note = null;
  if (f.toAmount !== undefined && t.toAmount === null) delete f.toAmount;
  if (f.originalCurrency !== undefined) {
    // Solo gastos e ingresos de una cuenta: el precio puede estar en otra moneda.
    if (!t.accountId || (t.kind !== 'expense' && t.kind !== 'income')) delete f.originalCurrency;
    else if (f.originalCurrency === null || f.originalCurrency === t.currency) {
      f.originalCurrency = null;
      f.originalAmount = null;
    } else if (!f.originalAmount && !t.originalAmount) {
      throw new AppError(`Falta el precio en ${f.originalCurrency}`, 400);
    }
  }
  if (f.originalAmount !== undefined && f.originalAmount !== null && !t.originalCurrency && !f.originalCurrency) delete f.originalAmount;
  if (f.statementMonth && !t.cardId) delete f.statementMonth;
  // Con monedas iguales los dos lados de una transferencia o pago son el mismo monto.
  if (f.amount && t.toAmount !== null && t.currency === t.toCurrency && f.toAmount === undefined) f.toAmount = f.amount;
  // Una compra suelta con tarjeta cambia de resumen si cambia la fecha.
  if (f.date && t.cardId && !t.installmentGroup && t.kind !== 'card_payment' && !f.statementMonth) {
    const card = await cardService.getOwned(prisma, userId, t.cardId);
    f.statementMonth = statementMonthFor(card, f.date, await cardService.overridesFor(prisma, card.id));
  }
  if (f.date) f.date = toDate(f.date);

  await prisma.$transaction(async (db) => {
    if (scope === 'group' && t.installmentGroup) {
      const shared = {};
      for (const k of ['description', 'note', 'categoryId']) {
        if (k in f) {
          shared[k] = f[k];
          delete f[k];
        }
      }
      if (Object.keys(shared).length) {
        await db.transaction.updateMany({ where: { installmentGroup: t.installmentGroup, userId }, data: shared });
      }
    }
    if (Object.keys(f).length) await db.transaction.update({ where: { id }, data: f });
  });
  const row = await prisma.transaction.findUnique({ where: { id }, include: serialize.TX_INCLUDE });
  return serialize.transaction(row);
}

async function remove(prisma, userId, id, scope = 'one') {
  const t = await getOwned(prisma, userId, id);
  checkNotLoan(t);
  if (scope === 'group' && t.installmentGroup) {
    await prisma.transaction.deleteMany({ where: { installmentGroup: t.installmentGroup, userId } });
  } else {
    await prisma.transaction.delete({ where: { id } });
  }
}

// CSV con todos los movimientos, para respaldo o planilla.
async function exportCsv(prisma, userId) {
  const rows = (await prisma.transaction.findMany({
    where: { userId },
    include: serialize.TX_INCLUDE,
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  })).map(serialize.transaction);
  const cols = [
    ['date', 'fecha'], ['kind', 'tipo'], ['description', 'descripcion'], ['amount', 'monto'], ['currency', 'moneda'],
    ['accountName', 'cuenta'], ['cardName', 'tarjeta'], ['statementMonth', 'resumen'], ['installmentNumber', 'cuota'],
    ['installmentTotal', 'cuotas'], ['categoryName', 'categoria'], ['toAccountName', 'cuenta_destino'],
    ['toAmount', 'monto_destino'], ['toCurrency', 'moneda_destino'], ['originalAmount', 'precio_original'], ['originalCurrency', 'moneda_original'], ['note', 'nota'],
  ];
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => c[1]).join(','), ...rows.map((r) => cols.map(([k]) => esc(r[k])).join(','))].join('\n');
}

module.exports = { list, create, update, remove, exportCsv };
