const { Joi, date, currency, money, id } = require('./joi');

const fields = {
  kind: Joi.string().valid('expense', 'income').label('El tipo'),
  description: Joi.string().max(191).label('La descripción'),
  amount: money().positive().label('El monto'),
  currency: currency().label('La moneda'),
  accountId: id().allow(null, '').label('La cuenta'),
  cardId: id().allow(null, '').label('La tarjeta'),
  categoryId: id().allow(null, '').label('La categoría'),
  frequency: Joi.string().valid('monthly', 'yearly', 'weekly').label('La frecuencia'),
  interval: Joi.number().integer().min(1).max(24).label('Cada cuánto'),
  nextDate: date().label('La próxima fecha'),
  endDate: date().allow(null, '').label('La fecha de fin'),
  autoCreate: Joi.boolean().label('Cargar solo'),
  active: Joi.boolean().label('Activo'),
  note: Joi.string().max(2000).allow('', null).label('La nota'),
};

const createRecurringSchema = Joi.object({
  ...fields,
  description: fields.description.required(),
  amount: fields.amount.required(),
  nextDate: fields.nextDate.required(),
});

const updateRecurringSchema = Joi.object(fields).min(1);

const registerRecurringSchema = Joi.object({
  amount: money().positive().label('El monto'),
  // Precio en otra moneda que la cuenta: lo que te cobraron en la de la cuenta.
  charged: money().positive().label('Lo cobrado'),
  date: date().label('La fecha'),
});

module.exports = { createRecurringSchema, updateRecurringSchema, registerRecurringSchema };
