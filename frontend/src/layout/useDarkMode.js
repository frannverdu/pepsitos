import { ref } from 'vue';

const KEY = 'finanzas_dark';
const stored = localStorage.getItem(KEY);
const dark = ref(stored === null ? window.matchMedia('(prefers-color-scheme: dark)').matches : stored === '1');
document.documentElement.classList.toggle('app-dark', dark.value);

export function useDarkMode() {
    const toggle = () => {
        dark.value = !dark.value;
        localStorage.setItem(KEY, dark.value ? '1' : '0');
        document.documentElement.classList.toggle('app-dark', dark.value);
    };
    return { dark, toggle };
}
