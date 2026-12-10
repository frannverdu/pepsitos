const { Joi, currency, money } = require('./joi');

const ACCOUNT_TYPES = ['bank', 'cash', 'wallet', 'investment'];

const fields = {
  name: Joi.string().max(100).label('El nombre'),
  type: Joi.string().valid(...ACCOUNT_TYPES).label('El tipo'),
  currency: currency().label('La moneda'),
  initialBalance: money().label('El saldo inicial'),
  color: Joi.string().max(30).allow(null, '').label('El color'),
  archived: Joi.boolean().label('Archivada'),
};

const createAccountSchema = Joi.object({
  ...fields,
  name: fields.name.required(),
  currency: fields.currency.required(),
});

const updateAccountSchema = Joi.object(fields).min(1);

module.exports = { createAccountSchema, updateAccountSchema, ACCOUNT_TYPES };
