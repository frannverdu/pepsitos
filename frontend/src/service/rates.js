import { ref } from 'vue';
import { apiService } from './api';

// Cotizaciones cargadas por el usuario, para sugerir cuánto cobran en otra moneda.
const rates = ref(null);
let loading = null;

function load() {
    loading ??= apiService.getRates().then((r) => (rates.value = r)).catch(() => (rates.value = []));
    return loading;
}

// Última cotización de una moneda (en la moneda principal).
function rateOf(cur) {
    const list = (rates.value ?? []).filter((r) => r.currency === cur).sort((a, b) => b.date.localeCompare(a.date));
    return list[0]?.rate ?? null;
}

// Cuánto vale 1 de `from` en `to`, o null si no hay cotización. Una moneda sin
// cotización se toma como la principal.
function factor(from, to) {
    if (from === to) return 1;
    const a = rateOf(from);
    const b = rateOf(to);
    if (!a && !b) return null;
    return (a ?? 1) / (b ?? 1);
}

// Para recargar después de cargar una cotización nueva.
function invalidate() {
    loading = null;
}

export const useRates = () => ({ rates, load, factor, invalidate });
