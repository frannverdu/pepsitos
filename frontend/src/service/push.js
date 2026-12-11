import { apiService } from './api';

// Notificaciones push del navegador o del celular (con la app instalada).

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// iPhone y iPad solo permiten notificaciones con la app agregada a la pantalla de inicio.
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function urlBase64ToUint8Array(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function sameKey(sub, publicKey) {
    const k = sub.options?.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k);
    const b = urlBase64ToUint8Array(publicKey);
    return a.length === b.length && a.every((x, i) => x === b[i]);
}

// Borra la suscripción de este dispositivo y la vuelve a crear (cuando el servidor la rechazó).
export async function resubscribe(publicKey) {
    const sub = await currentSubscription();
    if (sub) await sub.unsubscribe().catch(() => {});
    return enablePush(publicKey);
}

async function registration() {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) throw new Error('La app todavía no está instalada como PWA en este navegador. Recargá la página y probá de nuevo.');
    return navigator.serviceWorker.ready;
}

export async function currentSubscription() {
    if (!pushSupported()) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
}

export async function enablePush(publicKey) {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('No diste permiso para mostrar notificaciones. Podés habilitarlo en la configuración del navegador.');
    const reg = await registration();
    let sub = await reg.pushManager.getSubscription();
    // Si la suscripción del navegador se hizo con otras claves del servidor, no sirve: se rehace.
    if (sub && !sameKey(sub, publicKey)) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
    return apiService.pushSubscribe(sub.toJSON());
}

export async function disablePush() {
    const sub = await currentSubscription();
    if (!sub) return apiService.getPushStatus();
    const status = await apiService.pushUnsubscribe(sub.endpoint);
    await sub.unsubscribe();
    return status;
}
