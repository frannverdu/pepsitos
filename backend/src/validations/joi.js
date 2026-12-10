const BaseJoi = require('joi');

// Joi con mensajes en castellano. El nombre del campo sale de .label().
const messages = {
  'any.required': '{{#label}} es obligatorio',
  'any.only': '{{#label}} no es un valor válido',
  'any.unknown': '{{#label}} no se puede enviar',
  'string.empty': '{{#label}} no puede estar vacío',
  'string.base': '{{#label}} tiene que ser texto',
  'string.pattern.base': '{{#label}} tiene un formato inválido',
  'string.max': '{{#label}} es demasiado largo',
  'number.base': '{{#label}} tiene que ser un número',
  'number.positive': '{{#label}} tiene que ser mayor a cero',
  'number.min': '{{#label}} tiene que ser como mínimo {{#limit}}',
  'number.max': '{{#label}} tiene que ser como máximo {{#limit}}',
  'number.integer': '{{#label}} tiene que ser un número entero',
  'number.precision': '{{#label}} admite hasta 2 decimales',
  'boolean.base': '{{#label}} tiene que ser verdadero o falso',
  'date.invalid': '{{#label}} no es una fecha válida',
  'object.min': 'No hay nada para actualizar',
  'object.missing': 'Elegí {{#peersWithLabels}}',
  'object.xor': 'Elegí solo uno: {{#peersWithLabels}}',
};

const Joi = BaseJoi.defaults((schema) => schema.options({ messages, errors: { wrap: { label: false } } }));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const date = () => Joi.string().pattern(DATE_RE).custom((v, helpers) => {
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? helpers.error('date.invalid') : v;
});
const month = () => Joi.string().pattern(MONTH_RE);
const currency = () => Joi.string().uppercase().pattern(/^[A-Z]{3,4}$/);
const money = () => Joi.number().precision(2).max(9999999999999);
const id = () => Joi.string().max(40);

module.exports = { Joi, date, month, currency, money, id };
