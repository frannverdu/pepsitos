import { reactive, watch } from 'vue';

// Preferencias de este dispositivo (se guardan en el navegador).
const KEY = 'pepsitos_prefs';
const DEFAULTS = {
    // Carga rápida con el teclado de la app (números grandes y + para sumar).
    keypad: true,
    // Moneda en la que se ve el patrimonio ('ARS' o 'USD'; null = la principal).
    assetsCurrency: null
};

let saved = {};
try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
} catch {
    saved = {};
}
const prefs = reactive({ ...DEFAULTS, ...saved });
watch(prefs, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true });

export const usePrefs = () => prefs;
