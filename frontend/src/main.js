import { createApp } from 'vue';
import App from './App.vue';
import router from './router';

import Aura from '@primeuix/themes/aura';
import PrimeVue from 'primevue/config';
import ConfirmationService from 'primevue/confirmationservice';
import ToastService from 'primevue/toastservice';
import Tooltip from 'primevue/tooltip';

import 'primeicons/primeicons.css';
import '@/assets/main.css';
import { es } from '@/utils/locale-es';

const app = createApp(App);

app.use(router);
app.use(PrimeVue, {
    // Licencia PrimeUI (ver .env.example). Sin ella PrimeVue 5 muestra un aviso.
    license: import.meta.env.VITE_PRIMEUI_LICENSE,
    // Tema por defecto de PrimeVue (Aura), sin cambios.
    theme: {
        preset: Aura,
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

app.mount('#app');
