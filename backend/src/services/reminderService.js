const { addMonths, fromDate, monthOf, toDate, today } = require('../utils/dates');
const cardService = require('./cardService');
const recurringService = require('./recurringService');
const budgetService = require('./budgetService');
const anomalyService = require('./anomalyService');
const monthlyService = require('./monthlyService');

// Avisos del día: tarjetas que cierran en unos días, resúmenes por vencer o vencidos, gastos fijos
// pendientes de cargar, presupuestos cerca del tope y gastos para revisar.
// Se ven en la campanita y se mandan como notificación.
// Los de presupuestos y gastos raros se pueden descartar (`dismissable`) y por
// push se mandan una sola vez; los de tarjetas y gastos fijos siguen hasta resolverse.

const DAYS_AHEAD = 5;
// Cuántos días antes del cierre de una tarjeta se avisa lo que lleva el resumen.
const CLOSING_DAYS = 2;
// Los primeros días del mes se avisa que están los logros del mes anterior.
const MONTHLY_DAYS = 7;
// Cuántos días antes del vencimiento de la póliza de un seguro se avisa.
const INSURANCE_DAYS = 20;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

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
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, baseCurrency: true } });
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
    // Unos días antes del cierre: lo que lleva el resumen abierto, para frenar a tiempo.
    const open = card.currentStatement;
    const toClose = daysUntil(open.closingDate, now);
    const spent = Object.entries(open.totals)
      .filter(([, t]) => t.charged - t.refunded > 0)
      .map(([currency, t]) => ({ currency, amount: Math.round((t.charged - t.refunded) * 100) / 100 }));
    if (open.status === 'open' && toClose >= 0 && toClose <= CLOSING_DAYS && spent.length) {
      items.push({
        id: `closing:${card.id}:${open.month}`,
        type: 'closing',
        level: 'info',
        title: `${card.name} cierra ${toClose === 0 ? 'hoy' : toClose === 1 ? 'mañana' : `en ${toClose} días`}`,
        detail: 'lo que llevás en este resumen',
        date: open.closingDate,
        amounts: spent,
        link: `/tarjetas/${card.id}/${open.month}`,
        dismissable: true,
      });
    }
  }

  // Pólizas de seguro que vencen pronto (o vencieron hace poco), para renovar o comparar.
  const insured = await prisma.asset.findMany({
    where: { userId, archived: false, insuranceExpiry: { gte: toDate(addDays(now, -15)), lte: toDate(addDays(now, INSURANCE_DAYS)) } },
    select: { id: true, name: true, insuranceCompany: true, insuranceExpiry: true },
  });
  for (const a of insured) {
    const date = fromDate(a.insuranceExpiry);
    const days = daysUntil(date, now);
    items.push({
      id: `insurance:${a.id}:${date}`,
      type: 'insurance',
      level: days < 0 ? 'danger' : days <= 5 ? 'warn' : 'info',
      title: `Seguro de ${a.name}`,
      detail: `${a.insuranceCompany ? `${a.insuranceCompany}: ` : ''}la póliza ${whenText(days)}`,
      date,
      amounts: [],
      link: '/patrimonio',
      dismissable: true,
    });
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

  // Presupuestos del mes que pasaron el aviso o el tope. La clave cambia al
  // pasar el 100%, para volver a avisar aunque se haya descartado el primero.
  const { items: budgets } = await budgetService.list(prisma, user, { now });
  for (const b of budgets) {
    if (b.status === 'ok') continue;
    const over = b.status === 'over';
    items.push({
      id: `budget:${b.id}:${b.month}:${over ? 100 : b.alertPct}`,
      type: 'budget',
      level: over ? 'danger' : 'warn',
      title: b.categoryId ? `Presupuesto de ${b.name}` : 'Presupuesto total del mes',
      detail: over ? `te pasaste: usaste el ${Math.round(b.pct)}%` : `usaste el ${Math.round(b.pct)}%`,
      date: now,
      amounts: [],
      link: '/presupuestos',
      dismissable: true,
    });
  }

  const budgeted = new Set(budgets.map((b) => b.categoryId));
  for (const a of await anomalyService.detect(prisma, user, { now, budgeted })) {
    items.push({
      id: a.key,
      type: 'anomaly',
      kind: a.kind,
      level: a.level,
      title: a.title,
      detail: a.detail,
      date: a.date,
      amounts: a.amounts,
      link: a.link,
      dismissable: true,
    });
  }

  if (Number(now.slice(8, 10)) <= MONTHLY_DAYS) {
    const prev = addMonths(monthOf(now), -1);
    const m = await monthlyService.month(prisma, user, { month: prev, now });
    if (m.hasData) {
      items.push({
        id: `monthly:${prev}`,
        type: 'monthly',
        level: 'info',
        title: `Tus logros de ${MONTHS[Number(prev.slice(5, 7)) - 1]}`,
        detail: m.unlocked ? `sacaste ${m.unlocked} de ${m.achievements.length} 🏆` : 'mirá cómo te fue',
        date: now,
        amounts: [],
        link: `/mi-mes?mes=${prev}`,
        dismissable: true,
        unlocked: m.unlocked,
      });
    }
  }

  const marks = await prisma.noticeMark.findMany({ where: { userId, key: { in: items.map((i) => i.id) } } });
  const dismissed = new Set(marks.filter((m) => m.dismissedAt).map((m) => m.key));
  const notified = new Set(marks.filter((m) => m.notifiedAt).map((m) => m.key));
  return items
    .filter((i) => !dismissed.has(i.id))
    .map((i) => (i.dismissable ? { ...i, notified: notified.has(i.id) } : i))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// "Está bien": el aviso no vuelve a aparecer.
async function dismiss(prisma, userId, key) {
  await prisma.noticeMark.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, dismissedAt: new Date() },
    update: { dismissedAt: new Date() },
  });
  return { key };
}

// Lo que va en la notificación diaria: tarjetas y gastos fijos siempre; el resto
// solo la primera vez.
function forPush(items) {
  return items.filter((i) => !i.dismissable || !i.notified);
}

async function markNotified(prisma, userId, items) {
  const now = new Date();
  for (const i of items.filter((x) => x.dismissable)) {
    await prisma.noticeMark.upsert({
      where: { userId_key: { userId, key: i.id } },
      create: { userId, key: i.id, notifiedAt: now },
      update: { notifiedAt: now },
    });
  }
}

module.exports = { list, dismiss, forPush, markNotified, DAYS_AHEAD, CLOSING_DAYS, MONTHLY_DAYS };
