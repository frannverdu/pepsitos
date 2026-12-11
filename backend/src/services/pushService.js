const webpush = require('web-push');
const AppError = require('../utils/AppError');
const { toDate, today } = require('../utils/dates');

// Notificaciones push (Web Push con claves VAPID). Sin VAPID_PUBLIC_KEY y
// VAPID_PRIVATE_KEY en el entorno quedan apagadas; las claves se generan con
// `npm run vapid` y no deben cambiar, porque invalidan las suscripciones.

// Las claves se limpian por si se pegaron con comillas, espacios o en base64
// común (con + / =): web-push solo acepta base64 URL sin relleno. El subject
// tiene que ser un mailto: o una URL; si se puso solo el mail se le agrega.
const clean = (v) => String(v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
const b64url = (v) => clean(v).replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const publicKey = () => b64url(process.env.VAPID_PUBLIC_KEY) || null;
const privateKey = () => b64url(process.env.VAPID_PRIVATE_KEY) || null;
const enabled = () => Boolean(publicKey() && privateKey());

function subject() {
  let s = clean(process.env.VAPID_SUBJECT);
  if (/^[^@\s:]+@[^@\s]+$/.test(s)) s = `mailto:${s}`;
  return /^(mailto:\S+@\S+|https:\/\/\S+)$/.test(s) ? s : 'mailto:admin@pepsitos.app';
}

let configured = false;
function configure() {
  if (configured || !enabled()) return enabled();
  try {
    webpush.setVapidDetails(subject(), publicKey(), privateKey());
  } catch (err) {
    console.error('push: claves VAPID inválidas:', err.message);
    throw new AppError('Las claves de notificaciones del servidor no son válidas. Generá unas nuevas con `npm run vapid` y cargalas en VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY.', 500);
  }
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
// 404/410: el dispositivo ya no existe. 401/403: la suscripción se hizo con otras
// claves (o el servicio rechaza las nuestras); hay que volver a activarlas.
async function sendTo(prisma, userId, payload, failures = []) {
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
      failures.push(err.statusCode ?? 0);
      if ([401, 403, 404, 410].includes(err.statusCode)) {
        await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      }
      if (err.statusCode !== 404 && err.statusCode !== 410) {
        console.error('push:', err.statusCode ?? '', err.body || err.message);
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
    tag: 'pepsitos-recordatorios',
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
  const failures = [];
  const sent = await sendTo(prisma, userId, { title: 'Pepsitos', body: 'Las notificaciones funcionan 👌', url: '/', tag: 'pepsitos-test' }, failures);
  if (sent) return { sent, failed: failures.length };
  if (!failures.length) throw new AppError('No hay ningún dispositivo suscripto. Activá las notificaciones en este dispositivo.', 400);
  if (failures.some((c) => [401, 403, 404, 410].includes(c))) {
    throw new AppError('Este dispositivo tenía una suscripción vieja o inválida y la borramos. Volvé a activar las notificaciones.', 409);
  }
  throw new AppError(`El servicio de notificaciones no aceptó el aviso${failures[0] ? ` (código ${failures[0]})` : ''}. Probá de nuevo en un rato.`, 502);
}

module.exports = { status, subscribe, unsubscribe, sendTo, dailyReminders, test, summarize };
