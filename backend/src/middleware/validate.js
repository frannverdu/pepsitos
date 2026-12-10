// Valida req.body o req.query con un schema de Joi y deja el resultado en req.valid.
function validate(schema, source = 'body') {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source] ?? {}, { stripUnknown: source === 'query' });
    if (error) return res.status(400).json({ error: error.details[0].message });
    req.valid = value;
    next();
  };
}

module.exports = validate;
