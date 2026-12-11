const { Joi, money, month, id } = require('./joi');

const fields = {
  // null o vacío = total de gastos.
  categoryId: id().allow(null, '').label('La categoría'),
  amount: money().positive().label('El monto'),
  alertPct: Joi.number().integer().min(10).max(100).label('El aviso'),
  rollover: Joi.boolean().label('Acumular'),
};

const createBudgetSchema = Joi.object({ ...fields, amount: fields.amount.required() });
const updateBudgetSchema = Joi.object(fields).min(1);
const createManySchema = Joi.object({ items: Joi.array().items(createBudgetSchema).min(1).max(100).required().label('Los presupuestos') });
const listBudgetSchema = Joi.object({ month: month().label('El mes') });

module.exports = { createBudgetSchema, updateBudgetSchema, createManySchema, listBudgetSchema };
