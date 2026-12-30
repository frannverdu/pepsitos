# Frontend — Pepsitos

Vue 3 + Vite + **PrimeVue 5** con el tema por defecto (**Aura**, sin preset propio) y Tailwind 4 (`tailwindcss-primeui`). Sin plantilla: el layout (`layout/AppLayout.vue`) está hecho con componentes de PrimeVue (`Menu`, `Drawer`, `Button`). Los componentes se auto-importan (`unplugin-vue-components` + `PrimeVueResolver`).

## Gotchas

- **Licencia**: PrimeVue 5 muestra un aviso si no recibe una licencia PrimeUI. Se lee de `VITE_PRIMEUI_LICENSE` (`.env.local`, ver `.env.example`).
- **Capa CSS**: PrimeVue va en `cssLayer` `primevue` (ver `main.js`). Sin eso sus estilos le ganan a las utilidades de Tailwind (por ejemplo `text-right` en las celdas de `DataTable`).
- **InputNumber** actualiza el `v-model` recién al perder el foco: no deshabilitar el botón de guardar según ese valor; validar al guardar.
- **ApexCharts** pinta con atributos SVG, que no aceptan `var(--p-...)`: pasar colores concretos según el modo oscuro.
- Modo oscuro: clase `.app-dark` en `<html>` (`layout/useDarkMode.js`). En oscuro `primary.color` es violeta 400 (texto, bordes, foco) y los botones llenos usan violeta 600 con letra blanca (`theme/preset.js`); para fondos propios con letra blanca usar `var(--p-primary-600)`, no `--p-primary-color`.
- **Diálogos en el celular** (≤575px): `main.css` los convierte en hoja que sube desde abajo (menos los de `position="top"`, como el buscador) y `utils/sheetSwipe.js` los cierra al arrastrar la cabecera hacia abajo. No hace falta nada en cada `Dialog`.
- **TransactionFormDialog**: monto con `AmountInput big`; fecha con chips (hoy/ayer/anteayer) + `DatePicker`; ajuste con `ToggleSwitch`; nota plegada. El color sale de `tone` (rojo sale, verde entra, violeta transferencia) por las variables `--tone` / `--tone-fill`. La devolución no se marca en el formulario: se abre con `defaults: { cardId, refund: true }` desde `CardDetail` y `StatementDetail`.
- **CardPaymentDialog**: pagando en la moneda de la tarjeta desde una cuenta en esa moneda, ofrece sumar la parte en dólares del resumen ("Total a depositar"). La convierte con los pesos que costaron esos consumos (`originalAmount` vs `amount` de los ítems; lo cargado directo en dólares va al MEP) y guarda un `card_payment` por moneda.
- **Patrimonio** (`views/assets/AssetList.vue`): al abrir pide `refreshAssetPrices(60)` si hay bienes `auto` (precio de mercado); el formulario busca el precio con `getAssetQuote` al salir del ticker o con la lupa. Tortas por tipo y por moneda; aviso de los cargados a mano sin actualizar (`overview.stale`).
- **Botones de los formularios**: la última fila del `<form>` de un diálogo, si tiene el botón `type="submit"`, queda pegada abajo (`main.css`). Mantener ese orden (acciones al final del form).
- **Diálogos que se abren solos**: el `watch(visible, …)` que arma el formulario va con `{ immediate: true }` y al final del script, porque `AppLayout` carga algunos diálogos recién al usarlos y se montan ya abiertos.
- **Título de la barra**: `service/pageTitle.js` reemplaza el `meta.title` de la ruta (lo usan los detalles de tarjeta y resumen para mostrar el nombre). También cambia `document.title`. En la compu "Nuevo movimiento" va en la barra de arriba (no hay botón flotante).
- **Transiciones**: `AppLayout` anima la pantalla según la profundidad de la ruta (`page-fwd` al entrar a un detalle, `page-back` al volver, `page-in` entre secciones). `layout/useEdgeBack.js`: con la app instalada, deslizar desde el borde izquierdo vuelve atrás.
- **Celular**: debajo de `lg` el menú lateral se reemplaza por la barra inferior de `AppLayout.vue` (4 pantallas + "Más" con todo el menú) y el botón de agregar va en el medio. Las listas largas tienen versión en tarjetas (`components/TxCardList.vue`) en vez de `DataTable`.
- **Push**: `public/push-sw.js` se suma al service worker de `vite-plugin-pwa` con `workbox.importScripts`. La suscripción está en `service/push.js`.
- **PDF**: `utils/pdfText.js` usa `pdfjs-dist` con import dinámico (es pesado) para leer el texto de los resúmenes en el navegador.

## Datos

- `service/api.js`: todas las llamadas. JWT en `Authorization: Bearer`. Un 401 desloguea y manda a `/auth/login`.
- Cerrar sesión siempre con `signOut()` de `service/session.js`: da de baja el push del dispositivo y recarga la página para no dejar datos del usuario anterior en memoria.
- Avisos: `service/reminders.js` es el estado compartido entre la campanita y el resumen (`load`, `dismiss`). Después de crear un gasto, `service/budgetCheck.js` muestra un toast si un presupuesto pasó el aviso.
- Carga rápida: `/rapido` va fuera de `AppLayout` (pantalla completa). Los accesos directos del ícono están en `manifest.shortcuts` de `vite.config.mjs`. El login vuelve a `?volver=`.
- Categorías: usar `components/CategorySelect.vue` (agrupado por categoría, con buscador) y `categoryLabel(name, parentName)` para mostrar "Padre › Sub".
- Descripciones: `components/DescriptionInput.vue` autocompleta con `/transactions/suggestions` y emite `pick` con la sugerencia.
- `service/catalog.js`: cuentas, tarjetas y categorías compartidas. `reload()` después de cualquier cambio; `catalog.version` sube y las vistas que lo miran vuelven a pedir lo suyo.
- Fechas: la API usa `'YYYY-MM-DD'`; el `DatePicker` usa `Date`. Convertir con `toDateStr` / `fromDateStr` (`utils/format.js`).
