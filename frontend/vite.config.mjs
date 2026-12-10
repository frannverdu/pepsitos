import { fileURLToPath, URL } from 'node:url';

import { PrimeVueResolver } from '@primevue/auto-import-resolver';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
    server: {
        port: 5173,
        proxy: {
            '/api': {
                target: 'http://localhost:3000',
                changeOrigin: true
            }
        }
    },
    plugins: [
        vue(),
        tailwindcss(),
        Components({
            resolvers: [PrimeVueResolver()]
        }),
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg', 'apple-touch-icon.png', 'push-sw.js', 'shortcut-*.png'],
            manifest: {
                name: 'Pepsitos',
                short_name: 'Pepsitos',
                description: 'Tus gastos, tarjetas y presupuestos, claritos',
                lang: 'es',
                theme_color: '#7c3aed',
                background_color: '#f6f5fb',
                display: 'standalone',
                start_url: '/',
                icons: [
                    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
                ],
                // Accesos directos: en Android (y en la compu) aparecen al mantener
                // apretado el ícono de la app, y se pueden arrastrar a la pantalla de inicio.
                shortcuts: [
                    { name: 'Nuevo gasto', short_name: 'Gasto', url: '/rapido?tipo=gasto', icons: [{ src: 'shortcut-expense.png', sizes: '96x96', type: 'image/png' }] },
                    { name: 'Nuevo ingreso', short_name: 'Ingreso', url: '/rapido?tipo=ingreso', icons: [{ src: 'shortcut-income.png', sizes: '96x96', type: 'image/png' }] },
                    { name: 'Movimientos', short_name: 'Movimientos', url: '/movimientos', icons: [{ src: 'shortcut-list.png', sizes: '96x96', type: 'image/png' }] },
                    { name: 'Presupuestos', short_name: 'Presupuestos', url: '/presupuestos', icons: [{ src: 'shortcut-budget.png', sizes: '96x96', type: 'image/png' }] }
                ]
            },
            workbox: {
                navigateFallbackDenylist: [/^\/api\//],
                // Manejo de las notificaciones push (public/push-sw.js).
                importScripts: ['push-sw.js']
            }
        })
    ],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url))
        }
    }
});
