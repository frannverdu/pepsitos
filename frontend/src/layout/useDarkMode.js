import { ref } from 'vue';

const KEY = 'finanzas_dark';
const stored = localStorage.getItem(KEY);
const dark = ref(stored === null ? window.matchMedia('(prefers-color-scheme: dark)').matches : stored === '1');
apply();

// Modo oscuro y color de la barra del sistema (celular) a tono con el fondo.
function apply() {
    document.documentElement.classList.toggle('app-dark', dark.value);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark.value ? '#0f0c18' : '#f6f5fb');
}

export function useDarkMode() {
    const toggle = () => {
        dark.value = !dark.value;
        localStorage.setItem(KEY, dark.value ? '1' : '0');
        apply();
    };
    return { dark, toggle };
}
