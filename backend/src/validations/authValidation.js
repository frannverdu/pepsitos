const { Joi, currency } = require('./joi');

const loginSchema = Joi.object({
  email: Joi.string().email({ tlds: false }).required().label('El email'),
  password: Joi.string().required().label('La contraseña'),
});

const updateMeSchema = Joi.object({
  name: Joi.string().max(100).label('El nombre'),
  baseCurrency: currency().label('La moneda principal'),
}).min(1);

const changePasswordSchema = Joi.object({
  current: Joi.string().required().label('La contraseña actual'),
  password: Joi.string().min(6).max(100).required().label('La contraseña nueva'),
});

module.exports = { loginSchema, updateMeSchema, changePasswordSchema };
