const { Joi, month } = require('./joi');

const summaryQuerySchema = Joi.object({ month: month().label('El mes') });

module.exports = { summaryQuerySchema };
