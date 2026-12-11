const { toNumber } = require('./money');
const { fromDate } = require('./dates');

function account(a) {
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    currency: a.currency,
    initialBalance: toNumber(a.initialBalance),
    color: a.color,
    archived: a.archived,
  };
}

function card(c) {
  return {
    id: c.id,
    name: c.name,
    currency: c.currency,
    creditLimit: toNumber(c.creditLimit),
    closingDay: c.closingDay,
    dueDay: c.dueDay,
    payAccountId: c.payAccountId,
    color: c.color,
    archived: c.archived,
  };
}

function transaction(t) {
  return {
    id: t.id,
    kind: t.kind,
    date: fromDate(t.date),
    description: t.description,
    amount: toNumber(t.amount),
    currency: t.currency,
    accountId: t.accountId,
    accountName: t.account?.name ?? null,
    cardId: t.cardId,
    cardName: t.card?.name ?? null,
    categoryId: t.categoryId,
    categoryName: t.category?.name ?? null,
    // Para una subcategoría: la categoría de arriba.
    categoryParentName: t.category?.parent?.name ?? null,
    categoryColor: t.category?.color ?? t.category?.parent?.color ?? null,
    categoryEmoji: t.category?.emoji ?? t.category?.parent?.emoji ?? null,
    toAccountId: t.toAccountId,
    toAccountName: t.toAccount?.name ?? null,
    toAmount: toNumber(t.toAmount),
    toCurrency: t.toCurrency,
    originalAmount: toNumber(t.originalAmount),
    originalCurrency: t.originalCurrency ?? null,
    statementMonth: t.statementMonth,
    installmentGroup: t.installmentGroup,
    installmentNumber: t.installmentNumber,
    installmentTotal: t.installmentTotal,
    recurringId: t.recurringId,
    adjustment: t.adjustment ?? false,
    loanId: t.loanId ?? null,
    note: t.note,
  };
}

const TX_INCLUDE = {
  account: { select: { name: true } },
  toAccount: { select: { name: true } },
  card: { select: { name: true } },
  category: { select: { name: true, color: true, emoji: true, parent: { select: { name: true, color: true, emoji: true } } } },
};

module.exports = { account, card, transaction, TX_INCLUDE };
