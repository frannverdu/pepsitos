const { Joi } = require('./joi');

const createCategorySchema = Joi.object({
  name: Joi.string().max(60).required().label('El nombre'),
  kind: Joi.string().valid('expense', 'income').required().label('El tipo'),
  color: Joi.string().max(30).allow(null, '').label('El color'),
});

const updateCategorySchema = Joi.object({
  name: Joi.string().max(60).label('El nombre'),
  color: Joi.string().max(30).allow(null, '').label('El color'),
  archived: Joi.boolean().label('Archivada'),
}).min(1);

module.exports = { createCategorySchema, updateCategorySchema };
