const { fromDate, toDate, today } = require('../utils/dates');
const cardService = require('./cardService');
const recurringService = require('./recurringService');

// Avisos del día: resúmenes de tarjeta por vencer o vencidos y gastos fijos
// pendientes de cargar. Se ven en la campanita y se mandan como notificación.

const DAYS_AHEAD = 5;

function addDays(date, n) {
  const d = toDate(date);
  d.setUTCDate(d.getUTCDate() + n);
  return fromDate(d);
}

function daysUntil(date, now) {
  return Math.round((toDate(date) - toDate(now)) / 86400000);
}

function whenText(days) {
  if (days < 0) return days === -1 ? 'venció ayer' : `venció hace ${-days} días`;
  if (days === 0) return 'vence hoy';
  if (days === 1) return 'vence mañana';
  return `vence en ${days} días`;
}

async function list(prisma, userId, now = today()) {
  await recurringService.processDue(prisma, userId, now);
  const items = [];
  const limit = addDays(now, DAYS_AHEAD);

  const cards = (await cardService.list(prisma, userId)).filter((c) => !c.archived);
  for (const card of cards) {
    for (const st of [card.lastStatement, card.currentStatement]) {
      if (!['closed', 'overdue'].includes(st.status) || st.dueDate > limit) continue;
      const days = daysUntil(st.dueDate, now);
      const owed = Object.entries(st.totals)
        .filter(([, t]) => t.balance > 0)
        .map(([currency, t]) => ({ currency, amount: t.balance }));
      items.push({
        id: `card-${card.id}-${st.month}`,
        type: 'card',
        level: days < 0 ? 'danger' : days <= 2 ? 'warn' : 'info',
        title: `Resumen de ${card.name}`,
        detail: whenText(days),
        date: st.dueDate,
        amounts: owed,
        link: `/tarjetas/${card.id}/${st.month}`,
      });
    }
  }

  const recurrings = await prisma.recurring.findMany({
    where: { userId, active: true, autoCreate: false, nextDate: { lte: toDate(limit) } },
  });
  for (const r of recurrings) {
    const date = fromDate(r.nextDate);
    const days = daysUntil(date, now);
    items.push({
      id: `rec-${r.id}-${date}`,
      type: 'recurring',
      level: days < 0 ? 'danger' : days <= 1 ? 'warn' : 'info',
      title: r.description,
      detail: days < 0 ? `pendiente desde hace ${-days} días` : days === 0 ? 'es hoy' : days === 1 ? 'es mañana' : `en ${days} días`,
      date,
      amounts: [{ currency: r.currency, amount: Number(r.amount) }],
      link: '/recurrentes',
      recurringId: r.id,
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

module.exports = { list, DAYS_AHEAD };
