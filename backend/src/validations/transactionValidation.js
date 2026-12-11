const { Joi, date, month, currency, money, id } = require('./joi');

const KINDS = ['expense', 'income', 'transfer', 'card_payment'];

const createTransactionSchema = Joi.object({
  kind: Joi.string().valid(...KINDS).required().label('El tipo'),
  date: date().label('La fecha'),
  description: Joi.string().max(191).allow('').label('La descripción'),
  amount: money().positive().required().label('El monto'),
  note: Joi.string().max(2000).allow('', null).label('La nota'),
  categoryId: id().allow(null, '').label('La categoría'),
  accountId: id().label('La cuenta'),
  cardId: id().label('La tarjeta'),
  // Compras con tarjeta
  currency: currency().label('La moneda'),
  installments: Joi.number().integer().min(1).max(60).label('Las cuotas'),
  // Compra ya empezada: primera cuota a cargar (ej. 3 de 6).
  installmentFrom: Joi.number().integer().min(1).max(60).label('La cuota inicial'),
  // El monto es el de cada cuota, no el total.
  perInstallment: Joi.boolean().label('Monto por cuota'),
  // No cuenta como gasto ni ingreso, solo mueve el saldo.
  adjustment: Joi.boolean().label('Ajuste'),
  statementMonth: month().label('El resumen'),
  // Precio en otra moneda (ej. US$ 10) cobrado en la moneda de la cuenta o tarjeta: `amount` es lo cobrado.
  originalAmount: money().positive().label('El precio original'),
  originalCurrency: currency().label('La moneda del precio'),
  // Transferencias y pagos de tarjeta
  toAccountId: id().label('La cuenta de destino'),
  toAmount: money().positive().label('El monto acreditado'),
  toCurrency: currency().label('La moneda del resumen'),
});

const updateTransactionSchema = Joi.object({
  date: date().label('La fecha'),
  description: Joi.string().max(191).allow('').label('La descripción'),
  amount: money().positive().label('El monto'),
  toAmount: money().positive().label('El monto acreditado'),
  originalAmount: money().positive().label('El precio original'),
  // Cambiar la moneda del precio de un gasto o ingreso de cuenta (null: sin precio en otra moneda).
  originalCurrency: currency().allow(null).label('La moneda del precio'),
  note: Joi.string().max(2000).allow('', null).label('La nota'),
  categoryId: id().allow(null, '').label('La categoría'),
  statementMonth: month().label('El resumen'),
  adjustment: Joi.boolean().label('Ajuste'),
}).min(1);

const listTransactionsQuerySchema = Joi.object({
  month: month().label('El mes'),
  from: date().label('Desde'),
  to: date().label('Hasta'),
  accountId: id(),
  cardId: id(),
  categoryId: id(),
  kind: Joi.string().valid(...KINDS),
  q: Joi.string().max(100).allow(''),
});

const suggestQuerySchema = Joi.object({
  q: Joi.string().max(100).allow('').required(),
  kind: Joi.string().valid('expense', 'income'),
});

const scopeQuerySchema = Joi.object({
  scope: Joi.string().valid('one', 'group').default('one'),
});

const quickQuerySchema = Joi.object({ kind: Joi.string().valid('expense', 'income').default('expense').label('El tipo') });

module.exports = { quickQuerySchema, createTransactionSchema, updateTransactionSchema, listTransactionsQuerySchema, suggestQuerySchema, scopeQuerySchema, KINDS };
