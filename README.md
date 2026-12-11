# Pepsitos

App personal de gastos al estilo Mobills: cuentas en varias monedas, tarjetas de crédito con resúmenes, cuotas y el dólar MEP automático. Es una web instalable (PWA), así que se usa desde el navegador y se agrega a la pantalla de inicio del celular.

- **Backend**: Node.js + Express 5 + Prisma 6.19.3 + **MySQL**, validación con Joi y login con JWT.
- **Frontend**: Vue 3 + Vite + **PrimeVue 5** con su tema por defecto (Aura), Tailwind 4 y ApexCharts.

La estructura sigue la de Ojo del Yeti: rutas → controllers → services → Prisma, y en el front `service/api.js`, `views/` y `components/*Dialog.vue`.

## Qué hace

- **Cuentas** en cualquier moneda (banco, efectivo, billeteras, inversiones) con saldo inicial y saldo actual, y un gráfico chico de cómo cambió el saldo en los últimos 30 días.
- **Tarjetas de crédito** con límite, día de cierre y día de vencimiento.
  - Cada compra entra sola en el resumen que corresponde según la fecha.
  - **Cuotas**: se carga el total y se reparte en los resúmenes siguientes. Se pueden editar o borrar todas juntas.
  - Un mismo resumen puede tener **consumos en pesos y en dólares**, cada moneda con su saldo.
  - **Pagos** desde cualquier cuenta, incluso pagar el saldo en dólares con pesos.
  - **Fechas reales**: si el banco corre el cierre de un mes, se cargan las fechas reales y las compras se reacomodan.
  - Estado de cada resumen: próximo, abierto, a pagar, vencido o pagado.
- **Transferencias** entre cuentas, también con cambio de moneda (por ejemplo, comprar dólares).
- **Resumen mensual**: saldo (lo que tenés en tus cuentas; lo que debés de tarjetas se muestra aparte y no se resta), ingresos, gastos y gastos por categoría (con el detalle de cada subcategoría), todo convertido a la moneda principal. Entre pesos y dólares se usa el dólar MEP de cada fecha, que se trae solo (dolarapi.com y argentinadatos.com): no hace falta cargar cotizaciones.
- **Categorías y subcategorías** (Comida › Supermercado, Transporte › Seguro del auto). Las iniciales ya vienen armadas y se pueden editar. También se crean sin salir del gasto o ingreso: "＋ Nueva" en la carga rápida o "Crear …" al final del selector de categoría.
- **Ajustes**: marcá "Es un ajuste" en un gasto o ingreso (ej. plata que perdiste o encontraste): mueve el saldo de la cuenta pero no cuenta como gasto ni ingreso en el resumen, los reportes ni los presupuestos.
- **Forma de pago recordada**: al cargar un gasto o ingreso se propone la cuenta o tarjeta del último que cargaste.
- **Devoluciones en la tarjeta**: a una tarjeta no se le cargan ingresos; si te devuelven una compra, cargala con el botón "Devolución" de la tarjeta o del resumen (también desde la carga rápida) y se descuenta del resumen. En el inicio, los reportes y "Tu mes" la devolución baja el gasto (no cuenta como ingreso).
- **Autocompletar**: al escribir la descripción aparecen los movimientos anteriores parecidos con su categoría; al elegir uno se completan la categoría, la cuenta o tarjeta y el monto.
- **Buscador** por descripción, nota, categoría o monto, en el mes o en todos los meses.
- **Gastos fijos** (alquiler, servicios, sueldo, suscripciones en dólares): se cargan solos o te avisan para cargarlos con el monto real o saltearlos. Una suscripción en dólares pagada desde una cuenta en pesos se descuenta en pesos con el dólar MEP del día, y el total por mes junta pesos y dólares. Un gasto fijo corre desde que lo creás para adelante (no carga meses anteriores), y el movimiento que genera se puede editar como cualquier otro, incluso cambiarle la moneda del precio.
- **Presupuestos**: un tope por mes para cada categoría o para el total. Muestra cuánto queda por día y a cuánto llegás al ritmo actual, avisa al 80% y al pasarte, y los puede armar solo con tus promedios. Si activás **Acumular**, lo que no gastes se suma al mes siguiente y lo que te pasás se descuenta.
- **Gastos para revisar**: detecta cobros duplicados, suscripciones o servicios que subieron, categorías con mucho más gasto que lo habitual y gastos fuera de lo normal. Cada aviso se puede descartar.
- **Carga rápida** (`/rapido`): monto, tus categorías más usadas y el último medio de pago en una sola pantalla. En Android aparece al mantener apretado el ícono de la app (y se puede dejar como botón en la pantalla de inicio); en iPhone se arma con la app Atajos. Las instrucciones están en Ajustes → Acceso rápido.
- **Metas de ahorro** con aportes o atadas al saldo de una cuenta, y cuánto separar por mes para llegar.
- **Préstamos**: anotá la plata que prestaste o que te prestaron, con fecha de devolución, y registrá lo que se va devolviendo. Si sale o entra de una cuenta mueve su saldo pero no cuenta como gasto ni ingreso. Muestra cuánto te deben y cuánto debés (también en el inicio) y avisa cuando se acerca o pasa la fecha.
- **Avisos**: campanita con resúmenes por vencer y gastos fijos pendientes, y notificaciones push diarias en el celular.
- **Importar el resumen de la tarjeta**: subís el PDF (se lee en tu dispositivo, no se manda el archivo) o pegás el texto. Reconoce de qué tarjeta es y a qué resumen corresponde (por la fecha de cierre), y lo podés cambiar con un toque antes de cargar; también detecta cuotas, dólares y devoluciones, sugiere la categoría según lo que cargaste antes y marca lo que ya estaba cargado. Filtros para revisar rápido (sin categoría, ya cargados, en cuotas, devoluciones) y una categoría para todos de una vez.
- **Reportes**: ingresos, gastos y ahorro de los últimos meses, gastos e ingresos por categoría mes a mes (con un selector Gastos/Ingresos) y comparación con el mes anterior y el promedio.
- **Gastos en otra moneda pagados en pesos**: cargá el precio en dólares (por ejemplo US$ 10 de una suscripción) y cuánto te cobraron en pesos, tanto con una cuenta como con tarjeta (en un pago o en cuotas). Se descuenta en pesos y en las listas se ve el precio en dólares, con lo cobrado abajo. Te sugerimos lo cobrado con el dólar MEP del día. Para pagar en pesos el saldo en dólares de un resumen usá "Pagar resumen".
- **Lo que viene**: cuánto vas a pagar de tarjetas en los próximos 6 meses (resúmenes y cuotas), cuándo vence cada una y qué meses terminás de pagar compras en cuotas. Un par de días antes del cierre te avisamos lo que lleva el resumen.
- **Emojis por categoría**: cada categoría tiene su emoji (las iniciales ya vienen con uno) y se ve en los movimientos, el resumen, los presupuestos y la carga rápida.
- **Campos a la vista**: en el celular, el campo que estás completando se acomoda arriba del teclado y el menú de abajo se esconde mientras escribís.
- **Tirar para actualizar**: en el celular, arrastrá hacia abajo desde arriba de todo para recargar la pantalla.
- **Deshacer al borrar**: cuando borrás un movimiento o un pago de tarjeta aparece "Deshacer" durante 5 segundos, sin pedir confirmación.
- **Teclado de la app**: en el celular, al tocar un monto (carga rápida o el formulario de movimientos) sube desde abajo un teclado con números grandes, suma y resta (por ejemplo `1200+350`). Se cierra con "Listo" o tocando en otro lado. Se puede volver al teclado del celular con el botón del monto o apagarlo en Ajustes.
- **Buscador**: la lupa de arriba, `Ctrl/Cmd+K` o `/` buscan movimientos, cuentas, tarjetas, categorías y pantallas, y tienen accesos para cargar un gasto o un ingreso.
- **Accesos directos del ícono**: con la app instalada, mantené apretado el ícono para Nuevo gasto, Nuevo ingreso, Buscar o Movimientos.
- **Guía de inicio**: los primeros pasos (cuenta, tarjeta, primer gasto, gasto fijo, presupuesto e instalar la app) con su progreso. Se puede saltear cada paso, ocultarla y volver a mostrarla desde Ajustes.
- **Categoría automática**: mientras escribís la descripción la app elige la categoría (por lo que cargaste antes o, si es la primera vez, por comercios conocidos como Coto, Uber o Netflix). Si elegís otra a mano, se respeta.
- **Cuánto subió**: al cargar un gasto que ya pagaste antes te muestra el último precio y cuánto cambió contra hace unos meses (con un botón para usarlo). En Reportes, la lista de gastos que se repiten ordenados por cuánto aumentaron.
- **Tu mes**: un resumen por mes con estadísticas (gasto por día, días sin gastar, el gasto más grande, dónde más volviste, el día de la semana que más gastás...) y logros (ahorrar el 20%, gastar menos que el mes anterior, cumplir los presupuestos, días sin gastar, etc.). Los primeros 7 días de cada mes el inicio y la campanita te muestran los logros del mes que terminó.
- **Patrimonio (beta)**: FCI, cripto, acciones, bonos, plazos fijos, inmuebles y vehículos, con historial de valores y ganancia sobre lo invertido. Cada bien se carga en pesos, dólares u otra moneda, y todo el patrimonio se puede ver en ARS o en USD con el dólar MEP del día (de dolarapi.com; la evolución usa el MEP de cada fecha, de argentinadatos.com). Se ve solo en su pantalla: no se suma al saldo del resumen.
- **Varios usuarios**: cada uno con sus propios datos. El administrador los crea desde Ajustes.
- Exportación a CSV, modo oscuro y una barra inferior pensada para el celular. Al cargar un movimiento el monto va grande y centrado, y la fecha se elige con un toque (hoy, ayer, anteayer u otra del calendario). En el celular los formularios suben desde abajo, con los botones siempre a la vista, y se cierran deslizándolos hacia abajo; al entrar a un detalle la pantalla entra de costado y, con la app instalada, se vuelve deslizando desde el borde izquierdo.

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

El usuario de `ADMIN_EMAIL` es administrador: desde **Ajustes → Usuarios** crea los demás y les puede cambiar la contraseña.

Cualquiera puede crear su cuenta desde la pantalla de inicio (**Creá una**). Con `REGISTRATION=code` hace falta el código de invitación de `REGISTRATION_CODE`, y con `REGISTRATION=closed` solo el administrador crea usuarios. Cada cuenta arranca con las categorías iniciales y ve solo sus datos.

Seguridad de las cuentas:
- Cambiar la contraseña cierra la sesión en los otros dispositivos (también cuando la cambia el administrador).
- Cada usuario puede borrar su cuenta con todos sus datos desde **Ajustes → General**.
- Hay un límite de intentos por IP para entrar, crear cuentas y cambiar la contraseña.

### Opcionales

- **Notificaciones push**: `cd backend && npm run vapid` genera un par de claves; poné la pública y la privada en `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (y un `VAPID_SUBJECT` con tu mail). No las cambies después: invalidan las suscripciones (si pasa, la prueba de Ajustes rehace la suscripción del dispositivo). Se aceptan con comillas o espacios de más, y `VAPID_SUBJECT` puede ser solo el mail. El servidor manda los avisos una vez por día desde las 9 (hora de `TZ`). En iPhone hace falta agregar la app a la pantalla de inicio.

Los tests de integración usan la base de `TEST_DATABASE_URL`: aplican las migraciones, crean usuarios de prueba propios y los borran al terminar. Sin esa variable se saltean.

## Producción

`npm start` (en `backend/`) aplica las migraciones, asegura el usuario y levanta el servidor. Si existe `frontend/dist`, el mismo servidor sirve la app, así que alcanza con un solo servicio y una base MySQL (Railway, un VPS, etc.). También hay un `Dockerfile` que hace todo eso:

```bash
docker build --build-arg VITE_PRIMEUI_LICENSE=... -t pepsitos .
docker run -p 3000:3000 -e DATABASE_URL=mysql://... -e JWT_SECRET=... \
  -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... pepsitos
```

Para instalarla en el celular se tiene que servir por HTTPS.

### Railway

`railway.json` le dice a Railway que use el `Dockerfile` y que revise `/api/health`.

1. Nuevo proyecto → **Deploy from GitHub repo** → este repositorio.
2. En el mismo proyecto: **+ New → Database → MySQL**.
3. Variables del servicio de la app:
   - `DATABASE_URL` = `${{MySQL.MYSQL_URL}}`
   - `JWT_SECRET` = un texto largo y aleatorio (`openssl rand -hex 32`). Sin él el servidor no arranca.
   - `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`
   - `VITE_PRIMEUI_LICENSE` (se usa al compilar)
   - Opcionales: `REGISTRATION`, `REGISTRATION_CODE`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
4. **Settings → Networking → Generate Domain** para tener la dirección con HTTPS.

Cada push a `main` vuelve a desplegar.
