const webpush = require('web-push');
const AppError = require('../utils/AppError');
const { toDate, today } = require('../utils/dates');

// Notificaciones push (Web Push con claves VAPID). Sin VAPID_PUBLIC_KEY y
// VAPID_PRIVATE_KEY en el entorno quedan apagadas; las claves se generan con
// `npm run vapid` y no deben cambiar, porque invalidan las suscripciones.

const publicKey = () => process.env.VAPID_PUBLIC_KEY || null;
const enabled = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

let configured = false;
function configure() {
  if (configured || !enabled()) return enabled();
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@finanzas.local',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
  configured = true;
  return true;
}

async function status(prisma, userId) {
  const count = await prisma.pushSubscription.count({ where: { userId } });
  return { enabled: enabled(), publicKey: publicKey(), subscriptions: count };
}

async function subscribe(prisma, userId, { endpoint, keys }) {
  if (!enabled()) throw new AppError('Las notificaciones no están configuradas en el servidor', 400);
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { userId, p256dh: keys.p256dh, auth: keys.auth },
  });
  return status(prisma, userId);
}

async function unsubscribe(prisma, userId, endpoint) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  return status(prisma, userId);
}

// Manda un aviso a todos los dispositivos del usuario. Borra las suscripciones vencidas.
async function sendTo(prisma, userId, payload) {
  if (!configure()) return 0;
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
      );
      sent++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      } else {
        console.error('push:', err.statusCode ?? err.message);
      }
    }
  }
  return sent;
}

function summarize(items) {
  const first = items[0];
  const body = items.slice(0, 4).map((i) => `• ${i.title}: ${i.detail}`).join('\n');
  return {
    title: items.length === 1 ? first.title : `Tenés ${items.length} cosas para revisar`,
    body: items.length === 1 ? first.detail : body,
    url: items.length === 1 ? first.link : '/',
    tag: 'finanzas-recordatorios',
  };
}

// Una vez por día (desde las 9), a cada usuario con dispositivos suscriptos.
async function dailyReminders(prisma, { hour = 9, now = new Date() } = {}) {
  if (!enabled() || now.getHours() < hour) return 0;
  const reminderService = require('./reminderService');
  const day = today();
  const users = await prisma.user.findMany({
    where: {
      pushSubscriptions: { some: {} },
      OR: [{ lastReminderOn: null }, { lastReminderOn: { lt: toDate(day) } }],
    },
    select: { id: true },
  });
  let notified = 0;
  for (const u of users) {
    const items = reminderService.forPush(await reminderService.list(prisma, u.id, day));
    if (items.length && (await sendTo(prisma, u.id, summarize(items)))) {
      notified++;
      await reminderService.markNotified(prisma, u.id, items);
    }
    await prisma.user.update({ where: { id: u.id }, data: { lastReminderOn: toDate(day) } });
  }
  return notified;
}

async function test(prisma, userId) {
  if (!enabled()) throw new AppError('Las notificaciones no están configuradas en el servidor', 400);
  const sent = await sendTo(prisma, userId, { title: 'Finanzas', body: 'Las notificaciones funcionan 👌', url: '/', tag: 'finanzas-test' });
  if (!sent) throw new AppError('No hay ningún dispositivo suscripto', 400);
  return { sent };
}

module.exports = { status, subscribe, unsubscribe, sendTo, dailyReminders, test, summarize };
