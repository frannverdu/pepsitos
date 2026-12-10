import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'fz_session';
const MAX_AGE_DAYS = 60;

// Acceso de un solo usuario con contraseña (variable APP_PASSWORD).
// Sin contraseña configurada la API queda abierta: solo para desarrollo local.
export function createAuth(db, { password, secret }) {
  if (!secret) {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'session_secret'").get();
    secret = row?.value;
    if (!secret) {
      secret = randomBytes(32).toString('hex');
      db.prepare("INSERT INTO settings (key, value) VALUES ('session_secret', ?)").run(secret);
    }
  }
  const sign = (payload) => createHmac('sha256', secret).update(payload).digest('base64url');
  const same = (a, b) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
  };

  function readCookie(req) {
    const header = req.headers.cookie ?? '';
    for (const part of header.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === COOKIE) return decodeURIComponent(v.join('='));
    }
    return null;
  }
  function valid(req) {
    if (!password) return true;
    const token = readCookie(req);
    if (!token) return false;
    const [exp, sig] = token.split('.');
    return Boolean(sig) && same(sig, sign(exp)) && Number(exp) > Date.now();
  }

  return {
    login(req, res) {
      if (!password) return res.json({ ok: true });
      const given = String(req.body?.password ?? '');
      if (!same(sign(given), sign(password))) {
        return res.status(401).json({ error: 'Contraseña incorrecta' });
      }
      const exp = String(Date.now() + MAX_AGE_DAYS * 864e5);
      res.cookie(COOKIE, `${exp}.${sign(exp)}`, {
        httpOnly: true,
        sameSite: 'lax',
        secure: req.secure,
        maxAge: MAX_AGE_DAYS * 864e5,
      });
      res.json({ ok: true });
    },
    logout(req, res) {
      res.clearCookie(COOKIE);
      res.json({ ok: true });
    },
    session(req, res) {
      res.json({ authenticated: valid(req), auth_required: Boolean(password) });
    },
    require(req, res, next) {
      if (valid(req)) return next();
      res.status(401).json({ error: 'No autenticado' });
    },
  };
}
