const AppError = require('../utils/AppError');
const { toCents, fromCents, toNumber } = require('../utils/money');
const { fromDate, monthOf, toDate, today } = require('../utils/dates');
const accountService = require('./accountService');

// Metas de ahorro. Si la meta tiene una cuenta asociada (por ejemplo, una caja de
// ahorro en dólares solo para el viaje), lo ahorrado es el saldo de esa cuenta;
// si no, es la suma de los aportes que se van cargando a mano.

function monthsBetween(fromYm, toYm) {
  const [y1, m1] = fromYm.split('-').map(Number);
  const [y2, m2] = toYm.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

function serialize(g, balances, now = today()) {
  const target = toCents(g.targetAmount);
  const saved = g.accountId
    ? balances.get(g.accountId) ?? 0
    : g.contributions.reduce((s, c) => s + toCents(c.amount), 0);
  const remaining = Math.max(target - saved, 0);
  const targetDate = fromDate(g.targetDate);
  let monthsLeft = null;
  let perMonth = null;
  if (targetDate && remaining > 0) {
    // Se cuenta el mes actual: con meta en diciembre y hoy en octubre quedan 3 aportes.
    monthsLeft = Math.max(monthsBetween(monthOf(now), monthOf(targetDate)) + 1, 1);
    perMonth = fromCents(Math.ceil(remaining / monthsLeft));
  }
  return {
    id: g.id,
    name: g.name,
    currency: g.currency,
    targetAmount: toNumber(g.targetAmount),
    targetDate,
    accountId: g.accountId,
    accountName: g.account?.name ?? null,
    color: g.color,
    icon: g.icon,
    archived: g.archived,
    saved: fromCents(saved),
    remaining: fromCents(remaining),
    progress: target > 0 ? Math.min(Math.round((saved / target) * 1000) / 10, 100) : 0,
    done: saved >= target,
    late: Boolean(targetDate && targetDate < now && saved < target),
    monthsLeft,
    perMonth,
    contributions: g.accountId
      ? []
      : g.contributions
        .map((c) => ({ id: c.id, date: fromDate(c.date), amount: toNumber(c.amount), note: c.note }))
        .sort((a, b) => b.date.localeCompare(a.date)),
  };
}

const INCLUDE = { account: { select: { name: true } }, contributions: true };

async function getOwned(prisma, userId, id) {
  const g = await prisma.goal.findFirst({ where: { id, userId } });
  if (!g) throw new AppError('Meta no encontrada', 404);
  return g;
}

async function checkAccount(prisma, userId, accountId, currency) {
  if (!accountId) return;
  const a = await accountService.getOwned(prisma, userId, accountId);
  if (a.currency !== currency) throw new AppError(`La cuenta tiene que ser en ${currency}, como la meta`, 400);
}

async function list(prisma, userId) {
  const [goals, balances] = await Promise.all([
    prisma.goal.findMany({ where: { userId }, include: INCLUDE, orderBy: [{ archived: 'asc' }, { createdAt: 'asc' }] }),
    accountService.balances(prisma, userId),
  ]);
  return goals.map((g) => serialize(g, balances));
}

async function get(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  const [g, balances] = await Promise.all([
    prisma.goal.findUnique({ where: { id }, include: INCLUDE }),
    accountService.balances(prisma, userId),
  ]);
  return serialize(g, balances);
}

function clean(d) {
  const out = { ...d };
  if (out.targetDate !== undefined) out.targetDate = out.targetDate ? toDate(out.targetDate) : null;
  if (out.accountId === '') out.accountId = null;
  return out;
}

async function create(prisma, userId, data) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const currency = data.currency ?? user.baseCurrency;
  await checkAccount(prisma, userId, data.accountId, currency);
  const g = await prisma.goal.create({ data: { ...clean(data), currency, userId } });
  return get(prisma, userId, g.id);
}

async function update(prisma, userId, id, data) {
  const g = await getOwned(prisma, userId, id);
  const accountId = data.accountId !== undefined ? data.accountId : g.accountId;
  await checkAccount(prisma, userId, accountId, data.currency ?? g.currency);
  await prisma.goal.update({ where: { id }, data: clean(data) });
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.goal.delete({ where: { id } });
}

async function addContribution(prisma, userId, id, { date, amount, note }) {
  const g = await getOwned(prisma, userId, id);
  if (g.accountId) throw new AppError('Esta meta sigue el saldo de una cuenta: cargá un movimiento en esa cuenta', 400);
  await prisma.goalContribution.create({ data: { goalId: id, date: toDate(date ?? today()), amount, note: note || null } });
  return get(prisma, userId, id);
}

async function removeContribution(prisma, userId, id, contributionId) {
  await getOwned(prisma, userId, id);
  const { count } = await prisma.goalContribution.deleteMany({ where: { id: contributionId, goalId: id } });
  if (!count) throw new AppError('Aporte no encontrado', 404);
  return get(prisma, userId, id);
}

module.exports = { list, get, create, update, remove, addContribution, removeContribution };
