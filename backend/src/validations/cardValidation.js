const { Joi, currency, money, id, date } = require('./joi');

const day = () => Joi.number().integer().min(1).max(31);

const fields = {
  name: Joi.string().max(100).label('El nombre'),
  currency: currency().label('La moneda'),
  creditLimit: money().min(0).label('El límite'),
  closingDay: day().label('El día de cierre'),
  dueDay: day().label('El día de vencimiento'),
  payAccountId: id().allow(null).label('La cuenta de pago'),
  color: Joi.string().max(30).allow(null, '').label('El color'),
  archived: Joi.boolean().label('Archivada'),
};

const createCardSchema = Joi.object({
  ...fields,
  name: fields.name.required(),
  closingDay: fields.closingDay.required(),
  dueDay: fields.dueDay.required(),
});

const updateCardSchema = Joi.object(fields).min(1);

// Sin fechas = volver a las habituales.
const statementDatesSchema = Joi.object({
  closingDate: date().allow(null).label('La fecha de cierre'),
  dueDate: date().allow(null).label('La fecha de vencimiento'),
}).and('closingDate', 'dueDate');

module.exports = { createCardSchema, updateCardSchema, statementDatesSchema };
