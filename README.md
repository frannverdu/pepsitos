# Finanzas

App personal de gastos al estilo Mobills: cuentas en varias monedas, tarjetas de crédito con resúmenes, cuotas y cotizaciones. Es una web instalable (PWA): se usa desde el navegador y se agrega a la pantalla de inicio del celular.

## Qué hace

- **Cuentas** en cualquier moneda (banco, efectivo, billeteras, inversiones) con saldo inicial y saldo actual.
- **Tarjetas de crédito** con límite, día de cierre y día de vencimiento.
  - Cada compra entra sola en el resumen que corresponde según la fecha.
  - **Cuotas**: se carga el total y se reparte en los resúmenes siguientes.
  - Un mismo resumen puede tener **consumos en pesos y en dólares**, cada uno con su saldo.
  - **Pagos** desde cualquier cuenta, incluso pagar el saldo en dólares con pesos.
  - **Fechas reales**: si el banco corre el cierre de un mes, se cargan las fechas reales y las compras se reacomodan.
  - Estado de cada resumen: próximo, abierto, a pagar, vencido o pagado.
- **Transferencias** entre cuentas, también con cambio de moneda (por ejemplo, comprar dólares).
- **Resumen mensual**: patrimonio, ingresos, gastos y gastos por categoría, todo convertido a la moneda principal con las cotizaciones que cargues.
- Categorías editables, búsqueda y filtros, exportación a CSV y modo oscuro.

## Desarrollo

Requiere Node 22.13 o más nuevo (usa el SQLite que trae Node, sin dependencias nativas).

```bash
npm run install:all
npm run dev:api   # API en http://localhost:3000
npm run dev:web   # app en http://localhost:5173 (redirige /api a la API)
npm test          # tests del backend
```

Sin `APP_PASSWORD` la API no pide contraseña, cosa que sirve para desarrollo local.

## Producción

Un solo contenedor sirve la API y la app. Los datos quedan en un archivo SQLite dentro de `/data`, que tiene que estar en un volumen persistente.

```bash
docker build -t finanzas .
docker run -d -p 3000:3000 -v finanzas-data:/data \
  -e APP_PASSWORD='una-contraseña-larga' -e TRUST_PROXY=1 finanzas
```

Sirve en cualquier lugar que corra Docker con un disco persistente: Fly.io (con volumen), Railway, un VPS o una Raspberry Pi en tu casa. Para instalarla en el celular tiene que servirse por HTTPS.

**Backup**: copiá el archivo `finanzas.db` (o usá Ajustes → Exportar CSV).

## Estructura

```
backend/   API Express + SQLite (node:sqlite)
  src/dates.js   lógica de resúmenes y cuotas (funciones puras)
  src/app.js     rutas de la API
  src/auth.js    login con contraseña y cookie firmada
frontend/  React + Vite + vite-plugin-pwa
```

Los montos se guardan en centavos (enteros) para no tener errores de redondeo.
