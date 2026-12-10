const { Joi, date, currency, money, id } = require('./joi');

const fields = {
  name: Joi.string().max(100).label('El nombre'),
  currency: currency().label('La moneda'),
  targetAmount: money().positive().label('El objetivo'),
  targetDate: date().allow(null, '').label('La fecha objetivo'),
  accountId: id().allow(null, '').label('La cuenta'),
  color: Joi.string().max(20).allow(null, '').label('El color'),
  icon: Joi.string().max(40).allow(null, '').label('El ícono'),
  archived: Joi.boolean().label('Archivada'),
};

const createGoalSchema = Joi.object({ ...fields, name: fields.name.required(), targetAmount: fields.targetAmount.required() });
const updateGoalSchema = Joi.object(fields).min(1);
const contributionSchema = Joi.object({
  date: date().label('La fecha'),
  amount: money().invalid(0).required().label('El monto'),
  note: Joi.string().max(191).allow('', null).label('La nota'),
});

module.exports = { createGoalSchema, updateGoalSchema, contributionSchema };
