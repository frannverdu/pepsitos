const { Joi } = require('./joi');

const subscribeSchema = Joi.object({
  endpoint: Joi.string().uri().max(768).required().label('El endpoint'),
  expirationTime: Joi.any(),
  keys: Joi.object({
    p256dh: Joi.string().max(200).required().label('La clave'),
    auth: Joi.string().max(100).required().label('La clave'),
  }).required().label('Las claves'),
});

const unsubscribeSchema = Joi.object({ endpoint: Joi.string().max(768).required().label('El endpoint') });

module.exports = { subscribeSchema, unsubscribeSchema };
