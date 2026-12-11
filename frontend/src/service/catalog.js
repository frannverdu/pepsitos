import { reactive } from 'vue';
import { apiService } from './api';

// Cuentas, tarjetas y categorías que usan casi todas las pantallas y los diálogos.
// `version` sube en cada recarga para que las vistas vuelvan a pedir lo suyo.
const state = reactive({ accounts: [], cards: [], categories: [], loaded: false, version: 0 });

async function reload() {
    const [accounts, cards, categories] = await Promise.all([apiService.getAccounts(), apiService.getCards(), apiService.getCategories()]);
    Object.assign(state, { accounts, cards, categories, loaded: true });
    state.version++;
}

export const useCatalog = () => ({ catalog: state, reload });

// Emoji de una categoría (una subcategoría sin emoji usa el de arriba).
export function emojiOf(id) {
    if (!id) return null;
    const c = state.categories.find((x) => x.id === id);
    if (!c) return null;
    return c.emoji || (c.parentId ? state.categories.find((x) => x.id === c.parentId)?.emoji : null) || null;
}
