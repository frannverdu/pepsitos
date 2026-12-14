import { createApp } from 'vue';
import App from './App.vue';
import router from './router';

import PrimeVue from 'primevue/config';
import ConfirmationService from 'primevue/confirmationservice';
import ToastService from 'primevue/toastservice';
import Tooltip from 'primevue/tooltip';

import '@fontsource-variable/plus-jakarta-sans';
import 'primeicons/primeicons.css';
import '@/assets/main.css';
import { es } from '@/utils/locale-es';
import Pepsitos from '@/theme/preset';
import { keepFocusVisible } from '@/utils/keepFocusVisible';
import { sheetSwipe } from '@/utils/sheetSwipe';
import { registerSW } from 'virtual:pwa-register';

// App instalada: busca una versión nueva al abrirla, al volver a ella y cada
// 30 minutos; si hay, se recarga sola (registerType 'autoUpdate').
registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
        if (!reg) return;
        const check = () => reg.update().catch(() => {});
        setInterval(check, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
    }
});

const app = createApp(App);

app.use(router);
app.use(PrimeVue, {
    // Licencia PrimeUI (ver .env.example). Sin ella PrimeVue 5 muestra un aviso.
    license: import.meta.env.VITE_PRIMEUI_LICENSE,
    // Tema por defecto de PrimeVue (Aura) con el color y las formas de Pepsitos.
    theme: {
        preset: Pepsitos,
        options: {
            darkModeSelector: '.app-dark',
            // PrimeVue en su propia capa CSS, antes de las utilidades de Tailwind,
            // para que clases como text-right le ganen a los estilos de los componentes.
            cssLayer: {
                name: 'primevue',
                order: 'theme, base, primevue'
            }
        }
    },
    locale: es
});
app.use(ToastService);
app.use(ConfirmationService);
app.directive('tooltip', Tooltip);
// Red de seguridad: un error de la API que ninguna pantalla atrapó (por ejemplo al
// borrar desde una confirmación) se muestra en vez de fallar en silencio.
window.addEventListener('unhandledrejection', (e) => {
    const err = e.reason;
    if (!err?.api || err.status === 401) return;
    e.preventDefault();
    app.config.globalProperties.$toast?.add({ severity: 'error', summary: err.message, life: 4000 });
});
keepFocusVisible();
sheetSwipe();

// PrimeVue enfoca la X del diálogo al abrirlo y le fuerza el anillo de foco, que
// con dedo o mouse queda como un círculo raro. Se marca cómo se está usando la app
// para mostrar ese anillo solo con teclado (ver .pointer-input en main.css).
const root = document.documentElement;
document.addEventListener('pointerdown', () => root.classList.add('pointer-input'), { capture: true, passive: true });
document.addEventListener('keydown', (e) => e.key === 'Tab' && root.classList.remove('pointer-input'), { capture: true });

app.mount('#app');
