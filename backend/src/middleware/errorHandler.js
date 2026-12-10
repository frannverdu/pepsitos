// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido' });
  }
  if (err.code === 'P2025') {
    return res.status(404).json({ error: 'No encontrado' });
  }
  if (err.code === 'P2002') {
    return res.status(409).json({ error: 'Ya existe un registro con esos datos' });
  }
  if (err.code === 'P2003' || /foreign key constraint/i.test(err.message || '')) {
    return res.status(409).json({ error: 'Hay otros datos que dependen de este registro' });
  }

  console.error(err);
  res.status(500).json({ error: 'Error interno' });
}

module.exports = errorHandler;
