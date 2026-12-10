const { Joi, date, month, currency, money, id } = require('./joi');

const previewSchema = Joi.object({
  cardId: id().required().label('La tarjeta'),
  statementMonth: month().required().label('El resumen'),
  text: Joi.string().max(200000).label('El texto'),
  // Archivo en base64 (PDF o imagen) para leer con Claude.
  file: Joi.string().max(20 * 1024 * 1024).label('El archivo'),
  mediaType: Joi.string().valid('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif').label('El tipo de archivo'),
}).xor('text', 'file').with('file', 'mediaType');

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
