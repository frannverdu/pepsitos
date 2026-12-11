import { reactive } from 'vue';
import { apiService } from './api';

// Avisos compartidos entre la campanita y el resumen: tarjetas por vencer, gastos
// fijos pendientes, presupuestos y gastos para revisar.
const state = reactive({ items: [], loaded: false });

async function load() {
    state.items = await apiService.getReminders().catch(() => state.items);
    state.loaded = true;
}

// "Está bien": se saca de la lista y no vuelve a aparecer.
async function dismiss(item) {
    state.items = state.items.filter((r) => r.id !== item.id);
    await apiService.dismissReminder(item.id).catch(load);
}

// Ícono de cada tipo de aviso.
const ICONS = { card: 'pi pi-credit-card', recurring: 'pi pi-replay', budget: 'pi pi-chart-bar', dup: 'pi pi-clone', price: 'pi pi-arrow-up', cat: 'pi pi-chart-line', big: 'pi pi-bolt', monthly: 'pi pi-trophy', closing: 'pi pi-calendar-clock', insurance: 'pi pi-shield' };
const iconOf = (r) => ICONS[r.kind ?? r.type] ?? 'pi pi-info-circle';

export function useReminders() {
    return { reminders: state, load, dismiss, iconOf };
}
