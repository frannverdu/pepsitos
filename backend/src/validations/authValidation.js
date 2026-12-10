const { Joi, currency } = require('./joi');

const loginSchema = Joi.object({
  email: Joi.string().email({ tlds: false }).required().label('El email'),
  password: Joi.string().required().label('La contraseña'),
});

const updateMeSchema = Joi.object({
  name: Joi.string().max(100).label('El nombre'),
  baseCurrency: currency().label('La moneda principal'),
}).min(1);

module.exports = { loginSchema, updateMeSchema };
