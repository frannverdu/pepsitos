const AppError = require('../utils/AppError');
const { toCents, fromCents } = require('../utils/money');
const serialize = require('../utils/serialize');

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

module.exports = { getOwned, balances, list, get, create, update, remove };
