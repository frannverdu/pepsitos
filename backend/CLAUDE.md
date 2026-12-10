# Backend — Finanzas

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

## Seed / usuarios

`prisma/ensure-users.js` es idempotente: upsert del usuario de `ADMIN_EMAIL` y categorías iniciales. No borra nada. No hay seed que borre la base.

## Tests

`npm test` (Jest). `tests/utils` son unitarios. `tests/api` corre contra MySQL real en `TEST_DATABASE_URL`: hace `migrate deploy`, crea sus usuarios y los borra al final (no usa `migrate reset`).
