const { Joi, date, currency, money, id } = require('./joi');

const fields = {
  person: Joi.string().trim().min(1).max(100).label('La persona'),
  dueDate: date().allow(null, '').label('La fecha de devolución'),
  note: Joi.string().max(2000).allow(null, '').label('La nota'),
};

const createLoanSchema = Joi.object({
  ...fields,
  person: fields.person.required(),
  direction: Joi.string().valid('lent', 'borrowed').required().label('El tipo de préstamo'),
  currency: currency().required().label('La moneda'),
  amount: money().positive().required().label('El monto'),
  date: date().label('La fecha'),
  accountId: id().allow(null, '').label('La cuenta'),
});
const updateLoanSchema = Joi.object(fields).min(1);
const entrySchema = Joi.object({
  kind: Joi.string().valid('principal', 'payment').required().label('El tipo de movimiento'),
  amount: money().positive().required().label('El monto'),
  date: date().label('La fecha'),
  accountId: id().allow(null, '').label('La cuenta'),
  note: Joi.string().max(191).allow(null, '').label('La nota'),
});

module.exports = { createLoanSchema, updateLoanSchema, entrySchema };
