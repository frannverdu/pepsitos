import Aura from '@primeuix/themes/aura';
import { definePreset } from '@primeuix/themes';

// Tema de Pepsitos: Aura de PrimeVue con color propio (violeta) y bordes más redondeados.
export const brand = {
    from: '#7c3aed', // violet-600
    to: '#db2777' // pink-600
};

export default definePreset(Aura, {
    primitive: {
        borderRadius: { none: '0', xs: '4px', sm: '6px', md: '10px', lg: '12px', xl: '18px' }
    },
    semantic: {
        primary: {
            50: '{violet.50}',
            100: '{violet.100}',
            200: '{violet.200}',
            300: '{violet.300}',
            400: '{violet.400}',
            500: '{violet.500}',
            600: '{violet.600}',
            700: '{violet.700}',
            800: '{violet.800}',
            900: '{violet.900}',
            950: '{violet.950}',
            // En oscuro el violeta claro se lee mejor como texto, borde o foco
            // (contraste 6.5 contra las tarjetas); los botones llenos usan uno más
            // oscuro para que la letra blanca se lea (ver button abajo).
            color: 'light-dark({primary.600}, {primary.400})',
            contrastColor: 'light-dark(#ffffff, {primary.950})',
            hoverColor: 'light-dark({primary.700}, {primary.300})',
            activeColor: 'light-dark({primary.800}, {primary.200})'
        },
        surface: {
            0: '#ffffff',
            50: 'light-dark({slate.50}, #f7f6fb)',
            100: 'light-dark({slate.100}, #ecebf3)',
            200: 'light-dark({slate.200}, #d9d6e6)',
            300: 'light-dark({slate.300}, #b9b4cc)',
            400: 'light-dark({slate.400}, #8f88a8)',
            500: 'light-dark({slate.500}, #6b6585)',
            600: 'light-dark({slate.600}, #4f4a66)',
            700: 'light-dark({slate.700}, #36314a)',
            800: 'light-dark({slate.800}, #241f35)',
            900: 'light-dark({slate.900}, #1a1626)',
            950: 'light-dark({slate.950}, #0f0c18)',
        },
        formField: {
            paddingX: '0.75rem',
            paddingY: '0.5rem'
        }
    },
    components: {
        card: {
            root: { shadow: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 4px 16px -4px rgb(15 23 42 / 0.06)' },
            body: { padding: '1.25rem' },
            title: { fontSize: '1.05rem', fontWeight: '650' }
        },
        button: {
            root: {
                paddingY: '0.5rem',
                paddingX: '1rem',
                label: { fontWeight: '600' },
                primary: {
                    background: '{primary.600}',
                    hoverBackground: 'light-dark({primary.700}, {primary.500})',
                    activeBackground: 'light-dark({primary.800}, {primary.700})',
                    borderColor: '{primary.600}',
                    hoverBorderColor: 'light-dark({primary.700}, {primary.500})',
                    activeBorderColor: 'light-dark({primary.800}, {primary.700})',
                    color: '#ffffff',
                    hoverColor: '#ffffff',
                    activeColor: '#ffffff'
                }
            }
        },
        dialog: {
            root: { borderRadius: '20px' }
        }
    }
});
