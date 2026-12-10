const { Joi, date, currency } = require('./joi');

const upsertRateSchema = Joi.object({
  currency: currency().required().label('La moneda'),
  date: date().label('La fecha'),
  rate: Joi.number().positive().max(1e9).required().label('La cotización'),
});

module.exports = { upsertRateSchema };
