const { Joi, date, month, currency, money, id } = require('./joi');

const previewSchema = Joi.object({
  // Sin tarjeta o resumen se deducen del texto.
  cardId: id().allow(null, '').label('La tarjeta'),
  statementMonth: month().allow(null, '').label('El resumen'),
  text: Joi.string().max(200000).required().label('El texto'),
});

const commitSchema = Joi.object({
  cardId: id().required().label('La tarjeta'),
  statementMonth: month().required().label('El resumen'),
  items: Joi.array().min(1).max(500).items(Joi.object({
    date: date().required().label('La fecha'),
    description: Joi.string().max(191).allow('').required().label('La descripción'),
    amount: money().positive().required().label('El monto'),
    currency: currency().required().label('La moneda'),
    kind: Joi.string().valid('expense', 'income').required().label('El tipo'),
    categoryId: id().allow(null, '').label('La categoría'),
    installmentNumber: Joi.number().integer().min(1).max(60).allow(null).label('La cuota'),
    installmentTotal: Joi.number().integer().min(1).max(60).allow(null).label('Las cuotas'),
  }).unknown(true)).required().label('Los consumos'),
});

module.exports = { previewSchema, commitSchema };
