const { Joi, currency } = require('./joi');

const fields = {
  email: Joi.string().email({ tlds: false }).max(191).lowercase().label('El email'),
  name: Joi.string().max(100).allow('').label('El nombre'),
  password: Joi.string().min(6).max(100).label('La contraseña'),
  baseCurrency: currency().label('La moneda principal'),
  isAdmin: Joi.boolean().label('Administrador'),
};

const createUserSchema = Joi.object({ ...fields, email: fields.email.required(), password: fields.password.required() });
const updateUserSchema = Joi.object(fields).min(1);

module.exports = { createUserSchema, updateUserSchema };
