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
