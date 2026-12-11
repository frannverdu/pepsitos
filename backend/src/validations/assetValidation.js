const { Joi, date, currency, money } = require('./joi');

const fields = {
  name: Joi.string().max(100).label('El nombre'),
  type: Joi.string().valid('fci', 'crypto', 'stock', 'bond', 'fixed_term', 'real_estate', 'vehicle', 'other').label('El tipo'),
  currency: currency().label('La moneda'),
  quantity: Joi.number().min(0).max(1e15).allow(null).label('La cantidad'),
  unitPrice: Joi.number().min(0).max(1e13).allow(null).label('El precio'),
  value: money().min(0).label('El valor'),
  invested: money().min(0).allow(null).label('Lo invertido'),
  ticker: Joi.string().max(20).allow('', null).label('El ticker'),
  note: Joi.string().max(2000).allow('', null).label('La nota'),
  archived: Joi.boolean().label('Archivado'),
  // Seguro (vehículos e inmuebles).
  insuranceCompany: Joi.string().max(100).allow('', null).label('La aseguradora'),
  insuranceCoverage: Joi.string().max(60).allow('', null).label('La cobertura'),
  insurancePolicy: Joi.string().max(60).allow('', null).label('La póliza'),
  insuranceAmount: money().min(0).allow(null).label('La cuota del seguro'),
  insuranceCurrency: currency().allow(null).label('La moneda del seguro'),
  insuredValue: money().min(0).allow(null).label('La suma asegurada'),
  insuranceExpiry: date().allow(null).label('El vencimiento de la póliza'),
  // Gasto fijo mensual con la cuota: { accountId | cardId, nextDate }; null lo saca.
  insuranceRecurring: Joi.object({
    accountId: Joi.string().allow(null, ''),
    cardId: Joi.string().allow(null, ''),
    nextDate: date().label('La fecha del próximo pago'),
  }).allow(null).label('El gasto fijo del seguro'),
  // Fecha de la valuación (por defecto hoy).
  date: date().label('La fecha'),
};

const createAssetSchema = Joi.object({ ...fields, name: fields.name.required(), type: fields.type.required() });
const updateAssetSchema = Joi.object(fields).min(1);

module.exports = { createAssetSchema, updateAssetSchema };
