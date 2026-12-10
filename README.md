# Finanzas

App personal de gastos al estilo Mobills: cuentas en varias monedas, tarjetas de crédito con resúmenes, cuotas y cotizaciones. Es una web instalable (PWA), así que se usa desde el navegador y se agrega a la pantalla de inicio del celular.

- **Backend**: Node.js + Express 5 + Prisma 6.19.3 + **MySQL**, validación con Joi y login con JWT.
- **Frontend**: Vue 3 + Vite + **PrimeVue 5** con su tema por defecto (Aura), Tailwind 4 y ApexCharts.

La estructura sigue la de Ojo del Yeti: rutas → controllers → services → Prisma, y en el front `service/api.js`, `views/` y `components/*Dialog.vue`.

## Qué hace

- **Cuentas** en cualquier moneda (banco, efectivo, billeteras, inversiones) con saldo inicial y saldo actual.
- **Tarjetas de crédito** con límite, día de cierre y día de vencimiento.
  - Cada compra entra sola en el resumen que corresponde según la fecha.
  - **Cuotas**: se carga el total y se reparte en los resúmenes siguientes. Se pueden editar o borrar todas juntas.
  - Un mismo resumen puede tener **consumos en pesos y en dólares**, cada moneda con su saldo.
  - **Pagos** desde cualquier cuenta, incluso pagar el saldo en dólares con pesos.
  - **Fechas reales**: si el banco corre el cierre de un mes, se cargan las fechas reales y las compras se reacomodan.
  - Estado de cada resumen: próximo, abierto, a pagar, vencido o pagado.
- **Transferencias** entre cuentas, también con cambio de moneda (por ejemplo, comprar dólares).
- **Resumen mensual**: patrimonio, ingresos, gastos y gastos por categoría, todo convertido a la moneda principal con las cotizaciones que cargues.
- Categorías editables, filtros y búsqueda, exportación a CSV y modo oscuro.
- Cada usuario ve solo sus datos.

## Desarrollo

Requiere Node 22 y un MySQL 8.

```bash
npm run install:all
cp backend/.env.example backend/.env           # completar DATABASE_URL, JWT_SECRET y ADMIN_*
cp frontend/.env.example frontend/.env.local   # completar VITE_PRIMEUI_LICENSE
cd backend && npx prisma migrate dev && node prisma/ensure-users.js && cd ..
npm run dev:api   # API en http://localhost:3000
npm run dev:web   # app en http://localhost:5173 (redirige /api a la API)
npm test          # tests del backend
```

`prisma/ensure-users.js` crea (o actualiza) el usuario de `ADMIN_EMAIL` / `ADMIN_PASSWORD` con las categorías iniciales. Corre solo en cada `npm start`.

Los tests de integración usan la base de `TEST_DATABASE_URL`: aplican las migraciones, crean usuarios de prueba propios y los borran al terminar. Sin esa variable se saltean.

## Producción

`npm start` (en `backend/`) aplica las migraciones, asegura el usuario y levanta el servidor. Si existe `frontend/dist`, el mismo servidor sirve la app, así que alcanza con un solo servicio y una base MySQL (Railway, un VPS, etc.). También hay un `Dockerfile` que hace todo eso:

```bash
docker build --build-arg VITE_PRIMEUI_LICENSE=... -t finanzas .
docker run -p 3000:3000 -e DATABASE_URL=mysql://... -e JWT_SECRET=... \
  -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... finanzas
```

Para instalarla en el celular se tiene que servir por HTTPS.
