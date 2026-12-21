# Backend — Pepsitos

Express 5 + Prisma + MySQL. Estructura: `routes/` (auth y validación) → `controllers/` (finitos) → `services/` (lógica, reciben `prisma` como primer parámetro).

## Gotcha: versión de Prisma

`prisma` y `@prisma/client` pinneados a **exactamente 6.19.3** (sin `^`), igual que en Ojo del Yeti: la 7 rompe `url = env("DATABASE_URL")` en el schema.

## Errores

`middleware/errorHandler.js` centraliza: `AppError` (con `statusCode`) → ese status; Prisma `P2025` → 404, `P2002` → 409, FK → 409; lo demás → 500. Los controllers no hacen try/catch (Express 5 reenvía los errores de los handlers async).

## Validación

`middleware/validate.js` valida `req.body` (o `req.query`) con Joi y deja el resultado en `req.valid`. Los mensajes están en castellano (`validations/joi.js`): el nombre del campo sale de `.label('El monto')`.

## Datos

- Todo pertenece a un `User` (`userId`). Los services siempre buscan con `{ id, userId }` (`getOwned`): un id de otro usuario da 404.
- Montos: `DECIMAL(15,2)`. Se devuelven como `number`; las sumas se hacen en centavos enteros (`utils/money.js`).
- Fechas: columnas `DATE`. En la API son `'YYYY-MM-DD'` (`utils/dates.js`: `toDate` / `fromDate`). "Hoy" usa la zona del proceso (`TZ`).
- `Transaction.kind`: `expense`, `income`, `transfer`, `card_payment`. Lado origen `amount/currency/accountId`, lado destino `toAmount/toCurrency` con `toAccountId` o `cardId`.

## Tarjetas

- Un resumen se identifica por el mes en que cierra (`statementMonth`, `YYYY-MM`). `statementMonthFor` decide a cuál va una compra según `closingDay` o las fechas reales (`StatementOverride`).
- Cuotas: una fila por cuota con el mismo `installmentGroup`. La fecha de cada una es la de compra + n meses.
- Al cargar fechas reales o cambiar el día de cierre se llama a `reassignStatements`, que reubica las compras desde una fecha.
- El estado del resumen (`future/open/closed/overdue/paid`) se calcula, no se guarda.

## Categorías

Dos niveles: `Category.parentId` (una subcategoría no tiene hijas y es del mismo `kind`). `categoryService.list` devuelve una lista plana: cada categoría seguida de sus hijas, con `parentName`. Filtrar por una categoría incluye sus subcategorías; el resumen agrupa por la de arriba con `children`. Borrar una subcategoría pasa sus movimientos a la de arriba.

## Funciones que se apoyan en lo anterior

- `suggestionService`: agrupa el historial por descripción normalizada (sin acentos, números ni "MERPAGO*") y puntúa exacto/prefijo/contiene/palabras. `suggest` para autocompletar, `categorize` para el importador.
- `recurringService`: `nextDate` + `frequency`/`interval`, `anchorDay` para que un gasto del 31 vuelva al 31. `processDue` carga los automáticos vencidos (también atrasados); corre al pedir `/recurring`, `/summary`, `/reminders` y cada 30 minutos en `index.js`. Crea los movimientos con `transactionService.create` y `recurringId` (campo interno, no está en el schema de Joi).
- `importService` + `statementParser`: el parser es heurístico (formatos de fecha argentinos, `C.03/06`, USD, montos negativos, renglones de pagos y saldos ignorados). Una compra en cuotas importada usa `installmentFrom` + `perInstallment` con el `statementMonth` elegido. No hay lectura con IA: el PDF se pasa a texto en el navegador (`utils/pdfText.js`). `preview` acepta `cardId` y `statementMonth` opcionales: si faltan, `statementParser.cardFor` elige la tarjeta por palabras del nombre (empate o nada = la primera activa) y el resumen sale de `closingDate` ("cierre actual", nunca "anterior") o de la fecha del último consumo. Devuelve `{cardId, statementMonth, detected: {card, month}, existing, items}`; `existing` = movimientos que ya tiene ese resumen.
- `pushService`: Web Push con VAPID; sin claves queda apagado. `dailyReminders` avisa una vez por día por usuario (`User.lastReminderOn`) y borra suscripciones 404/410.
- `Transaction.adjustment`: ajuste que mueve el saldo pero se excluye de resumen, reportes, presupuestos, “Tu mes”, anomalías y sugerencias (filtrar `adjustment: false` en toda consulta nueva de gastos/ingresos). `recurringService`: con cuenta, `currency` puede ser distinta de la de la cuenta; al cargarlo se convierte con `rateService.exchange` (MEP o cotización del usuario) y queda con `originalAmount`/`originalCurrency`. `GET /api/rates/mep`. `rateService.converter` usa el MEP (`mepService`) entre ARS y USD/USDT a cada fecha y cae en las cotizaciones guardadas (tabla `Rate`, ya sin pantalla en Ajustes) para otras monedas o si la API no responde.
- Un `income` con `cardId` es una devolución: en `summaryService`, `reportService.evolution` y `monthlyService` resta del gasto en vez de sumar ingreso. `reportService.evolution` devuelve `categories` (gastos) e `incomeCategories` (ingresos), con la misma forma; `summaryService.monthly` igual con `byCategory` e `incomeByCategory`.
- Rendimiento: `utils/attachCategories` agrega la categoría (y la de arriba) a cada fila con una sola consulta; usarlo en vez de `category: { select … }` cuando se leen muchos movimientos. `suggestionService.history` se guarda en memoria por persona y se invalida con `utils/writeVersion`, que el cliente de `utils/prisma` sube en cada escritura de `Transaction` o `Category` (no escribir esas tablas con SQL crudo).
- `Budget.rollover`/`rolloverFrom` (YYYY-MM): el tope de un mes es `amount` + `carry`, la suma de (amount − gastado) de cada mes desde `rolloverFrom` hasta el anterior (puede ser negativo). Activarlo pone `rolloverFrom` en el mes actual; desactivarlo lo borra. `list` devuelve `amount` (fijo), `carry` y `limit` (el del mes).
- `loanService` (préstamos): `Loan` (`direction` lent|borrowed, `person`, `currency`, `dueDate`) con `LoanEntry` (`principal` = prestado, `payment` = devuelto). Si el movimiento usa una cuenta (misma moneda) se crea un `Transaction` con `adjustment: true` y `loanId` (`LoanEntry.transactionId`); esos movimientos no se pueden editar ni borrar desde `/api/transactions` (400). Borrar el préstamo borra sus movimientos en cascada. `summaryService` devuelve `loans: { owedToMe, iOwe }` en moneda principal y `reminderService` avisa (`type: 'loan'`) cuando la fecha de devolución está a `DAYS_AHEAD` días o pasó.
- `assetService` (patrimonio beta): cada cambio de valor hace upsert de un `AssetValuation` del día. No se suma al saldo del resumen (`summaryService.netWorth` = saldo de las cuentas; la deuda de tarjetas va aparte en `cardDebt` y no se resta). `overview(…, display)` acepta `?currency=ARS|USD`: entre pesos y dólares usa `mepService` (dolarapi.com actual + argentinadatos.com histórico, caché en memoria, `MEP_URL`/`MEP_HISTORY_URL` para cambiarlas; en tests no sale a internet salvo que se configure la URL) y si no hay datos cae en la cotización del usuario.
- `Asset.share` (%, 100 por defecto): bien compartido. `value` es el valor entero y `myValue` = value × share / 100 es lo que suma al patrimonio (`overview`, evolución y `values`); `invested` es lo que puso la persona y la ganancia se calcula contra `myValue`. La evolución usa el `share` actual para todo el historial.
- `priceService` (precios de mercado, sin clave): cripto con CoinGecko (`/simple/price`, símbolos comunes en `COINS`, el resto por `/search`), acciones/CEDEARs/bonos con data912 (`/live/arg_stocks|arg_cedears|arg_bonds|usa_stocks`). En USD busca primero la acción en EE.UU. (MELI) y después el CEDEAR en dólares del panel argentino (MELID tal cual, o el ticker + "D" para los que no están en EE.UU., como SPY → SPYD; bonos AL30 → AL30D); los bonos cotizan cada 100 y se guarda el precio de 1. Caché en memoria de 10 min; en tests no sale a internet salvo `PRICES_CRYPTO_URL`/`PRICES_MARKET_URL`. `assetService.refreshPrices` (`POST /api/assets/prices`, `maxAgeMinutes` para saltear los recientes) actualiza los bienes `auto` (cripto/acción/bono con ticker y cantidad) y deja la valuación del día; `GET /api/assets/quote?type&ticker&currency` para el formulario. `overview` también devuelve `byCurrency` y `stale` (cargados a mano sin actualizar hace más de `STALE_DAYS` = 30).
- `budgetService`: un `Budget` por categoría (con sus subcategorías) o con `categoryId` null para el total; mismo criterio que el resumen (fecha de compra, moneda principal). `suggestions` propone el promedio de los 3 meses completos anteriores.
- `anomalyService.detect`: cobros duplicados (`dup`), cargos mensuales que subieron (`price`), categorías sobre su promedio (`cat`, salvo las que tienen presupuesto o un gasto `big` que lo explica) y gastos fuera de lo normal (`big`). Calcula todo al pedirlo, no guarda nada.
- `monthlyService.month` (`GET /api/reports/monthly?month=`): "Tu mes", estadísticas y logros de un mes en la moneda principal. Las compras en cuotas no cuentan como "el gasto más grande" sino como cuotas nuevas (primera cuota en el mes). Sin movimientos no hay logros. `reminderService` agrega un aviso `monthly` (los primeros `MONTHLY_DAYS` = 7 días) con los logros del mes anterior; se puede descartar y el push sale una vez.
- `reminderService.list` suma presupuestos y gastos para revisar con `dismissable: true`. `NoticeMark` guarda los descartados y los ya mandados por push: esos se mandan una sola vez (`forPush` / `markNotified`). La clave de un presupuesto cambia al pasar el 100% para volver a avisar.
- Gastos fijos: `claim` corre `nextDate` con un `updateMany` condicionado a la fecha leída antes de crear el movimiento. Así dos `processDue` a la vez (el resumen y los avisos se piden juntos) o un doble toque en "Cargar" no duplican; si crear el movimiento falla, la fecha vuelve atrás.
- Sesiones: el JWT lleva `tv` = `User.tokenVersion`; `authUser` rechaza los que no coinciden. Cambiar la contraseña (el usuario o el admin) incrementa la versión; `changePassword` devuelve un token nuevo.
- `middleware/rateLimit.js`: en memoria, por IP o por `key`. En los tests no corre salvo `inTests`.
- Todas las rutas usan el parser JSON de 1 MB (el importador solo recibe texto).
- `index.js` no arranca sin `JWT_SECRET` (16+ caracteres) y cierra prolijo con SIGTERM.
- Usuarios: `User.isAdmin`; `/api/users` pasa por `requireAdmin`. Un admin no puede borrarse ni quitarse el rol.

## Seed / usuarios

`prisma/ensure-users.js` es idempotente: upsert del usuario de `ADMIN_EMAIL` (como administrador) y categorías iniciales. No borra nada. No hay seed que borre la base.

## Tests

`npm test` (Jest). `tests/utils` son unitarios. `tests/api/flow.test.js` cubre cuentas, tarjetas y resúmenes; `tests/api/features.test.js` las funciones agregadas después. `tests/api` corre contra MySQL real en `TEST_DATABASE_URL`: hace `migrate deploy`, crea sus usuarios y los borra al final (no usa `migrate reset`).

- `cardService.upcoming` (`GET /api/cards/upcoming`): lo que hay que pagar de las tarjetas en los próximos 6 meses, agrupado por mes de vencimiento (los vencidos van al mes actual, juntos por tarjeta). `reminderService` avisa `closing` los `CLOSING_DAYS` (2) días antes del cierre con lo que lleva el resumen abierto; se puede descartar.
- `Category.emoji`: las iniciales traen uno (`DEFAULT_CATEGORIES`; la migración `category_emoji` se los pone a las que ya existían). Una subcategoría sin emoji usa el de arriba (`categoryEmoji` en los movimientos).
- `Transaction.originalAmount`/`originalCurrency`: gasto o ingreso con precio en otra moneda cobrado en la de la cuenta o tarjeta. `amount`/`currency` es lo cobrado (lo que cuenta para saldos, gastos, reportes y presupuestos); en cuotas se reparten los dos montos. En tarjeta, lo que se le debe es el precio: `cardService.debtOf` manda esos consumos al total del resumen en `originalCurrency` (US$ 3,75 que costaron $ 6.160 suman US$ 3,75 al resumen y nada a los pesos); lo usan `totalsByMonth`, `upcoming` y la deuda de `summaryService`.
- `GET /api/auth/me/progress` (`authService.progress`): cuántas cuentas, tarjetas, movimientos, presupuestos y gastos fijos tiene el usuario, para la guía de inicio del front.
- `accountService.trend` (`GET /api/accounts/trend`): saldo de cada cuenta día por día en los últimos 30 días (`points`) y `change`; se calcula hacia atrás desde el saldo actual, así que respeta el saldo inicial y las transferencias (`toAccountId` + `toAmount`).
- `transactionService.insert` reintenta si MySQL corta la transacción por bloqueo (P2034, pedidos a la vez).
- `suggestionService.guess` (`GET /api/transactions/guess?q=&kind=`): categoría probable para una descripción (`source` `history` o `keyword`; `KEYWORDS`/`keywordCategory` viven acá y los usa también el importador) y `price` (último precio y `priceCompare` contra ~6, 12 o 3 meses, sin cuotas y en la misma moneda). Null si no hay nada.
- `suggestionService.priceChanges` (`GET /api/reports/prices`): gastos con 3 o más pagos, el último en los últimos 2,5 meses, con su cambio de precio y el último precio de cada mes (12 meses).
- `pushService`: las claves VAPID se limpian (comillas, espacios, base64 común) y un `VAPID_SUBJECT` sin `mailto:` se completa; si igual son inválidas da un error claro en vez de 500. Al enviar, 401/403/404/410 borran la suscripción; `test` responde 409 si la del dispositivo era vieja (el front la rehace y reintenta).
