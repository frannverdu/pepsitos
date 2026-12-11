const { Joi } = require('./joi');

const createCategorySchema = Joi.object({
  name: Joi.string().max(60).required().label('El nombre'),
  // Para una subcategoría el tipo sale de la categoría de arriba.
  kind: Joi.string().valid('expense', 'income').label('El tipo'),
  parentId: Joi.string().max(40).allow(null, '').label('La categoría'),
  color: Joi.string().max(30).allow(null, '').label('El color'),
  emoji: Joi.string().max(16).allow(null, '').label('El emoji'),
});

const updateCategorySchema = Joi.object({
  name: Joi.string().max(60).label('El nombre'),
  color: Joi.string().max(30).allow(null, '').label('El color'),
  emoji: Joi.string().max(16).allow(null, '').label('El emoji'),
  archived: Joi.boolean().label('Archivada'),
  parentId: Joi.string().max(40).allow(null, '').label('La categoría'),
}).min(1);

module.exports = { createCategorySchema, updateCategorySchema };
