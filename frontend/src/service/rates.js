import { ref } from 'vue';
import { apiService } from './api';

// Cotizaciones para sugerir cuánto cobran en otra moneda: el dólar MEP del día
// (de una API pública) y, para otras monedas, las que haya cargado el usuario.
const rates = ref(null);
const mep = ref(null);
let loading = null;

function load() {
    loading ??= Promise.all([
        apiService.getRates().catch(() => []),
        apiService.getMep().catch(() => null)
    ]).then(([r, m]) => {
        mep.value = m;
        rates.value = r;
    });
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
    const dollar = (c) => c === 'USD' || c === 'USDT';
    if (mep.value?.rate) {
        if (dollar(from) && to === 'ARS') return mep.value.rate;
        if (from === 'ARS' && dollar(to)) return 1 / mep.value.rate;
    }
    const a = rateOf(from);
    const b = rateOf(to);
    if (!a && !b) return null;
    return (a ?? 1) / (b ?? 1);
}

// Para recargar después de cargar una cotización nueva.
function invalidate() {
    loading = null;
}

export const useRates = () => ({ rates, mep, load, factor, invalidate });
