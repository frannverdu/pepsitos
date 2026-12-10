# Frontend — Finanzas

Vue 3 + Vite + **PrimeVue 5** con el tema por defecto (**Aura**, sin preset propio) y Tailwind 4 (`tailwindcss-primeui`). Sin plantilla: el layout (`layout/AppLayout.vue`) está hecho con componentes de PrimeVue (`Menu`, `Drawer`, `Button`). Los componentes se auto-importan (`unplugin-vue-components` + `PrimeVueResolver`).

## Gotchas

- **Licencia**: PrimeVue 5 muestra un aviso si no recibe una licencia PrimeUI. Se lee de `VITE_PRIMEUI_LICENSE` (`.env.local`, ver `.env.example`).
- **Capa CSS**: PrimeVue va en `cssLayer` `primevue` (ver `main.js`). Sin eso sus estilos le ganan a las utilidades de Tailwind (por ejemplo `text-right` en las celdas de `DataTable`).
- **InputNumber** actualiza el `v-model` recién al perder el foco: no deshabilitar el botón de guardar según ese valor; validar al guardar.
- **ApexCharts** pinta con atributos SVG, que no aceptan `var(--p-...)`: pasar colores concretos según el modo oscuro.
- Modo oscuro: clase `.app-dark` en `<html>` (`layout/useDarkMode.js`).

## Datos

- `service/api.js`: todas las llamadas. JWT en `Authorization: Bearer`. Un 401 desloguea y manda a `/auth/login`.
- `service/catalog.js`: cuentas, tarjetas y categorías compartidas. `reload()` después de cualquier cambio; `catalog.version` sube y las vistas que lo miran vuelven a pedir lo suyo.
- Fechas: la API usa `'YYYY-MM-DD'`; el `DatePicker` usa `Date`. Convertir con `toDateStr` / `fromDateStr` (`utils/format.js`).
