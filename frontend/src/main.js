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
keepFocusVisible();

app.mount('#app');
