// Límite simple de pedidos, en memoria (alcanza para un solo servidor).
// Por defecto cuenta por IP; `key` permite contar por usuario y `skip`, no contar
// algunos pedidos. En los tests no se aplica salvo que se pida (`inTests`).
function rateLimit({ max, windowMs, key = (req) => req.ip, skip = () => false, message, inTests = false }) {
  const hits = new Map();
  return (req, res, next) => {
    if ((process.env.NODE_ENV === 'test' && !inTests) || skip(req)) return next();
    const now = Date.now();
    const k = key(req);
    let h = hits.get(k);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + windowMs };
      hits.set(k, h);
    }
    h.count++;
    if (hits.size > 10000) for (const [x, v] of hits) if (v.reset <= now) hits.delete(x);
    if (h.count > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      return res.status(429).json({ error: message ?? 'Demasiados intentos. Probá de nuevo en un rato.' });
    }
    next();
  };
}

module.exports = rateLimit;
