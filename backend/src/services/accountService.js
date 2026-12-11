const AppError = require('../utils/AppError');
const { toCents, fromCents } = require('../utils/money');
const serialize = require('../utils/serialize');
const { fromDate, toDate, today } = require('../utils/dates');

async function getOwned(prisma, userId, id) {
  const a = await prisma.account.findFirst({ where: { id, userId } });
  if (!a) throw new AppError('Cuenta no encontrada', 404);
  return a;
}

// Saldo de cada cuenta del usuario (en centavos), con todos sus movimientos.
async function balances(prisma, userId) {
  const accounts = await prisma.account.findMany({ where: { userId }, select: { id: true, initialBalance: true } });
  const result = new Map(accounts.map((a) => [a.id, toCents(a.initialBalance)]));

  const out = await prisma.transaction.groupBy({
    by: ['accountId', 'kind'],
    where: { userId, accountId: { not: null } },
    _sum: { amount: true },
  });
  for (const r of out) {
    const sign = r.kind === 'income' ? 1 : -1;
    result.set(r.accountId, (result.get(r.accountId) ?? 0) + sign * toCents(r._sum.amount));
  }

  const inbound = await prisma.transaction.groupBy({
    by: ['toAccountId'],
    where: { userId, kind: 'transfer', toAccountId: { not: null } },
    _sum: { toAmount: true },
  });
  for (const r of inbound) {
    result.set(r.toAccountId, (result.get(r.toAccountId) ?? 0) + toCents(r._sum.toAmount));
  }
  return result;
}

async function list(prisma, userId) {
  const [accounts, bal] = await Promise.all([
    prisma.account.findMany({ where: { userId }, orderBy: [{ archived: 'asc' }, { name: 'asc' }] }),
    balances(prisma, userId),
  ]);
  return accounts.map((a) => ({ ...serialize.account(a), balance: fromCents(bal.get(a.id) ?? 0) }));
}

async function get(prisma, userId, id) {
  const a = await getOwned(prisma, userId, id);
  const bal = await balances(prisma, userId);
  return { ...serialize.account(a), balance: fromCents(bal.get(a.id) ?? 0) };
}

async function create(prisma, userId, data) {
  const a = await prisma.account.create({ data: { ...data, color: data.color || null, userId } });
  return get(prisma, userId, a.id);
}

async function update(prisma, userId, id, data) {
  const a = await getOwned(prisma, userId, id);
  if (data.currency && data.currency !== a.currency) {
    const used = await prisma.transaction.count({ where: { OR: [{ accountId: id }, { toAccountId: id }] } });
    if (used > 0) throw new AppError('No se puede cambiar la moneda de una cuenta con movimientos', 409);
  }
  await prisma.account.update({ where: { id }, data });
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.account.delete({ where: { id } });
}

// Saldo de cada cuenta al final de cada uno de los últimos `days` días, para el
// gráfico chico de Cuentas. Se parte del saldo de hoy y se va para atrás
// restando lo que entró y salió después de cada día (los movimientos con fecha
// futura también: el saldo de las cuentas los incluye).
async function trend(prisma, userId, days = 30, now = today()) {
  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = toDate(now);
    d.setUTCDate(d.getUTCDate() - i);
    dates.push(fromDate(d));
  }
  const [bal, rows] = await Promise.all([
    balances(prisma, userId),
    prisma.transaction.findMany({
      where: { userId, date: { gt: toDate(dates[0]) }, OR: [{ accountId: { not: null } }, { toAccountId: { not: null } }] },
      select: { kind: true, date: true, amount: true, accountId: true, toAccountId: true, toAmount: true },
    }),
  ]);
  // Cambio de cada cuenta por fecha, en centavos.
  const deltas = new Map();
  const add = (id, date, cents) => {
    if (!deltas.has(id)) deltas.set(id, []);
    deltas.get(id).push({ date, cents });
  };
  for (const r of rows) {
    const date = fromDate(r.date);
    if (r.accountId) add(r.accountId, date, (r.kind === 'income' ? 1 : -1) * toCents(r.amount));
    if (r.kind === 'transfer' && r.toAccountId) add(r.toAccountId, date, toCents(r.toAmount ?? r.amount));
  }
  const items = {};
  for (const [id, total] of bal) {
    const list = deltas.get(id) ?? [];
    const points = dates.map((d) => fromCents(total - list.filter((x) => x.date > d).reduce((s, x) => s + x.cents, 0)));
    items[id] = { points, change: fromCents(toCents(points.at(-1)) - toCents(points[0])) };
  }
  return { from: dates[0], to: dates.at(-1), items };
}

module.exports = { getOwned, balances, list, get, create, update, remove, trend };
