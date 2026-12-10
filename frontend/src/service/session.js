import { apiService } from './api';
import { useAuthStore } from './authStore';
import { currentSubscription } from './push';

// Cerrar sesión: este dispositivo deja de recibir los avisos del usuario (si no,
// en un celular compartido le seguirían llegando a quien entre después) y se
// recarga la página para no dejar en memoria los datos de la sesión anterior.
// Con `server: false` (la sesión ya no sirve) solo se da de baja en el navegador.
export async function signOut({ server = true } = {}) {
    try {
        const sub = await currentSubscription();
        if (sub) {
            if (server) await apiService.pushUnsubscribe(sub.endpoint).catch(() => {});
            await sub.unsubscribe();
        }
    } catch {
        // Sin service worker o sin permiso: no hay nada que dar de baja.
    }
    useAuthStore().logout();
    window.location.href = '/auth/login';
}
