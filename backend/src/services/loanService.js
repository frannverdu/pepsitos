const AppError = require('../utils/AppError');
const { toCents, fromCents, toNumber } = require('../utils/money');
const { fromDate, toDate, today } = require('../utils/dates');
const accountService = require('./accountService');

// Préstamos: plata que la persona prestó (lent: "te deben") o que le prestaron
// (borrowed: "debés"). Cada movimiento (lo prestado y cada devolución) puede
// mover una cuenta: se guarda como un ajuste con loanId, así cambia el saldo
// pero no cuenta como gasto ni ingreso. Esos movimientos se editan solo desde acá.

const DIRECTIONS = ['lent', 'borrowed'];

// Qué tipo de movimiento genera cada cosa y con qué descripción.
function txFor(loan, kind) {
  const out = (loan.direction === 'lent') === (kind === 'principal');
  const text = {
    lent: { principal: `Le prestaste a ${loan.person}`, payment: `${loan.person} te devolvió` },
    borrowed: { principal: `Te prestó ${loan.person}`, payment: `Le devolviste a ${loan.person}` },
  }[loan.direction][kind];
  return { kind: out ? 'expense' : 'income', description: text };
}

async function getOwned(prisma, userId, id) {
  const loan = await prisma.loan.findFirst({ where: { id, userId } });
  if (!loan) throw new AppError('Préstamo no encontrado', 404);
  return loan;
}

async function checkAccount(prisma, userId, accountId, currency) {
  if (!accountId) return null;
  const a = await accountService.getOwned(prisma, userId, accountId);
  if (a.archived) throw new AppError('La cuenta está archivada', 400);
  if (a.currency !== currency) throw new AppError(`La cuenta tiene que ser en ${currency}, como el préstamo`, 400);
  return a;
}

function serialize(loan, txById, now = today()) {
  let lent = 0;
  let paid = 0;
  const entries = loan.entries
    .map((e) => {
      const cents = toCents(e.amount);
      if (e.kind === 'principal') lent += cents;
      else paid += cents;
      const tx = e.transactionId ? txById.get(e.transactionId) : null;
      return {
        id: e.id,
        kind: e.kind,
        date: fromDate(e.date),
        amount: toNumber(e.amount),
        note: e.note,
        accountId: tx?.accountId ?? null,
        accountName: tx?.account?.name ?? null,
        transactionId: tx ? e.transactionId : null,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'principal' ? 1 : -1));
  const balance = lent - paid;
  const dueDate = fromDate(loan.dueDate);
  const settled = balance <= 0;
  const first = entries.at(-1);
  return {
    id: loan.id,
    person: loan.person,
    direction: loan.direction,
    currency: loan.currency,
    dueDate,
    note: loan.note,
    date: first?.date ?? fromDate(loan.createdAt),
    // La cuenta del préstamo original, para proponerla al registrar una devolución.
    accountId: entries.findLast((e) => e.kind === 'principal')?.accountId ?? null,
    lent: fromCents(lent),
    paid: fromCents(paid),
    balance: fromCents(balance),
    progress: lent > 0 ? Math.min(Math.round((paid / lent) * 1000) / 10, 100) : 0,
    settled,
    overdue: Boolean(!settled && dueDate && dueDate < now),
    entries,
  };
}

const ENTRY_INCLUDE = { entries: true };

async function txMap(prisma, loans) {
  const ids = loans.flatMap((l) => l.entries.map((e) => e.transactionId)).filter(Boolean);
  if (!ids.length) return new Map();
  const txs = await prisma.transaction.findMany({
    where: { id: { in: ids } },
    select: { id: true, accountId: true, account: { select: { name: true } } },
  });
  return new Map(txs.map((t) => [t.id, t]));
}

// Totales abiertos por moneda: lo que te deben y lo que debés.
function totals(items) {
  const sum = (direction) => {
    const out = {};
    for (const l of items) if (l.direction === direction && !l.settled) out[l.currency] = fromCents((toCents(out[l.currency] ?? 0)) + toCents(l.balance));
    return Object.entries(out).map(([currency, amount]) => ({ currency, amount }));
  };
  return { owedToMe: sum('lent'), iOwe: sum('borrowed') };
}

async function list(prisma, userId, now = today()) {
  const loans = await prisma.loan.findMany({ where: { userId }, include: ENTRY_INCLUDE, orderBy: { createdAt: 'desc' } });
  const txById = await txMap(prisma, loans);
  const items = loans
    .map((l) => serialize(l, txById, now))
    // Primero los abiertos (los vencidos arriba, después por fecha de devolución), al final los saldados.
    .sort((a, b) => Number(a.settled) - Number(b.settled)
      || Number(b.overdue) - Number(a.overdue)
      || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')
      || b.date.localeCompare(a.date));
  return { items, totals: totals(items) };
}

async function get(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  const loan = await prisma.loan.findUnique({ where: { id }, include: ENTRY_INCLUDE });
  return serialize(loan, await txMap(prisma, [loan]));
}

// Guarda un movimiento del préstamo y, si hay cuenta, el ajuste en esa cuenta.
async function writeEntry(db, userId, loan, { kind, amount, date, accountId, note }) {
  let transactionId = null;
  if (accountId) {
    const { kind: txKind, description } = txFor(loan, kind);
    const tx = await db.transaction.create({
      data: {
        userId, kind: txKind, date: toDate(date), description, amount, currency: loan.currency,
        accountId, adjustment: true, loanId: loan.id, note: note || null,
      },
    });
    transactionId = tx.id;
  }
  return db.loanEntry.create({ data: { loanId: loan.id, kind, date: toDate(date), amount, note: note || null, transactionId } });
}

async function create(prisma, userId, data) {
  if (!DIRECTIONS.includes(data.direction)) throw new AppError('Elegí si prestaste o te prestaron', 400);
  const currency = data.currency;
  await checkAccount(prisma, userId, data.accountId, currency);
  const loan = await prisma.$transaction(async (db) => {
    const l = await db.loan.create({
      data: {
        userId, person: data.person.trim(), direction: data.direction, currency,
        dueDate: data.dueDate ? toDate(data.dueDate) : null, note: data.note || null,
      },
    });
    await writeEntry(db, userId, l, { kind: 'principal', amount: data.amount, date: data.date ?? today(), accountId: data.accountId, note: null });
    return l;
  });
  return get(prisma, userId, loan.id);
}

async function update(prisma, userId, id, data) {
  const loan = await getOwned(prisma, userId, id);
  const patch = {};
  if (data.person !== undefined) patch.person = data.person.trim();
  if (data.dueDate !== undefined) patch.dueDate = data.dueDate ? toDate(data.dueDate) : null;
  if (data.note !== undefined) patch.note = data.note || null;
  await prisma.$transaction(async (db) => {
    const updated = await db.loan.update({ where: { id }, data: patch });
    // Con otro nombre, los movimientos de las cuentas también cambian de descripción.
    if (patch.person && patch.person !== loan.person) {
      const entries = await db.loanEntry.findMany({ where: { loanId: id, transactionId: { not: null } } });
      for (const e of entries) {
        await db.transaction.update({ where: { id: e.transactionId }, data: { description: txFor(updated, e.kind).description } });
      }
    }
  });
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  // Los movimientos de las cuentas se borran con el préstamo (en cascada).
  await prisma.loan.delete({ where: { id } });
}

// Una devolución (payment) o sumar más plata al préstamo (principal).
async function addEntry(prisma, userId, id, data) {
  const loan = await getOwned(prisma, userId, id);
  await checkAccount(prisma, userId, data.accountId, loan.currency);
  if (data.kind === 'payment') {
    const current = await get(prisma, userId, id);
    if (toCents(data.amount) > toCents(current.balance)) {
      throw new AppError(`La devolución no puede ser mayor a lo que falta (${loan.currency} ${current.balance.toLocaleString('es-AR')})`, 400);
    }
  }
  await prisma.$transaction((db) => writeEntry(db, userId, loan, { ...data, date: data.date ?? today() }));
  return get(prisma, userId, id);
}

async function removeEntry(prisma, userId, id, entryId) {
  await getOwned(prisma, userId, id);
  const entry = await prisma.loanEntry.findFirst({ where: { id: entryId, loanId: id } });
  if (!entry) throw new AppError('Movimiento no encontrado', 404);
  const entries = await prisma.loanEntry.findMany({ where: { loanId: id } });
  const sum = (kind, except) => entries.filter((e) => e.kind === kind && e.id !== except).reduce((s, e) => s + toCents(e.amount), 0);
  if (entry.kind === 'principal') {
    if (!entries.some((e) => e.kind === 'principal' && e.id !== entryId)) {
      throw new AppError('Es lo único que se prestó: borrá el préstamo entero', 400);
    }
    if (sum('principal', entryId) < sum('payment')) {
      throw new AppError('Ya se devolvió más que lo que quedaría prestado: borrá antes alguna devolución', 400);
    }
  }
  await prisma.$transaction(async (db) => {
    await db.loanEntry.delete({ where: { id: entryId } });
    if (entry.transactionId) await db.transaction.deleteMany({ where: { id: entry.transactionId, userId } });
  });
  return get(prisma, userId, id);
}

module.exports = { list, get, create, update, remove, addEntry, removeEntry, totals };
