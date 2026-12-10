// Límite simple de pedidos por IP, en memoria (alcanza para un solo servidor).
// En los tests no se aplica.
function rateLimit({ max, windowMs }) {
  const hits = new Map();
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();
    const now = Date.now();
    const key = req.ip;
    let h = hits.get(key);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + windowMs };
      hits.set(key, h);
    }
    h.count++;
    if (hits.size > 10000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    if (h.count > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      return res.status(429).json({ error: 'Demasiados intentos. Probá de nuevo en un rato.' });
    }
    next();
  };
}

module.exports = rateLimit;
