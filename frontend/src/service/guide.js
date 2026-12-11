import { reactive, watch } from 'vue';
import { useAuthStore } from './authStore';

// Estado de la guía de inicio de cada usuario en este dispositivo: si la ocultó,
// qué pasos salteó y si la pidió de nuevo desde Ajustes.
const stores = new Map();

export function useGuide() {
    const { user } = useAuthStore();
    const key = `pepsitos_guide_${user.value?.id ?? 'anon'}`;
    if (!stores.has(key)) {
        let saved = {};
        try {
            saved = JSON.parse(localStorage.getItem(key) ?? '{}');
        } catch {
            saved = {};
        }
        const s = reactive({ hidden: false, skipped: [], forced: false, ...saved });
        watch(s, (v) => localStorage.setItem(key, JSON.stringify(v)), { deep: true });
        stores.set(key, s);
    }
    return stores.get(key);
}
