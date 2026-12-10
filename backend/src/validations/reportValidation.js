const { Joi, month } = require('./joi');

const evolutionQuerySchema = Joi.object({
  months: Joi.number().integer().min(2).max(36).default(12).label('La cantidad de meses'),
  month: month().label('El mes'),
});

const monthlyQuerySchema = Joi.object({
  month: month().label('El mes'),
});

module.exports = { evolutionQuerySchema, monthlyQuerySchema };
