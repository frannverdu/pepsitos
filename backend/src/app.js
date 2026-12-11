require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');

const errorHandler = require('./middleware/errorHandler');

const app = express();

// Detrás del proxy de Railway (o cualquier otro): la IP real viene en X-Forwarded-For.
app.set('trust proxy', 1);
// La app se sirve desde el mismo dominio que la API, así que no hace falta CORS.
// Si el frontend está en otro dominio, ponerlo en CORS_ORIGIN (varios separados por coma).
if (process.env.CORS_ORIGIN) app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) }));
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
// El importador lee su propio cuerpo (más grande) después de autenticar: ver importRoutes.
const json = express.json({ limit: '1mb' });
app.use((req, res, next) => (req.path.startsWith('/api/import') ? next() : json(req, res, next)));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/accounts', require('./routes/accountRoutes'));
app.use('/api/cards', require('./routes/cardRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/transactions', require('./routes/transactionRoutes'));
app.use('/api/rates', require('./routes/rateRoutes'));
app.use('/api/summary', require('./routes/summaryRoutes'));
app.use('/api/recurring', require('./routes/recurringRoutes'));
app.use('/api/goals', require('./routes/goalRoutes'));
app.use('/api/loans', require('./routes/loanRoutes'));
app.use('/api/assets', require('./routes/assetRoutes'));
app.use('/api/budgets', require('./routes/budgetRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/reminders', require('./routes/reminderRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/import', require('./routes/importRoutes'));
app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));

// Si existe la app compilada (frontend/dist), la sirve el mismo servidor.
const web = process.env.WEB_DIR || path.join(__dirname, '../../frontend/dist');
if (fs.existsSync(web)) {
  app.use(express.static(web, {
    index: false,
    // Los archivos con hash se pueden guardar para siempre; el resto (index.html,
    // service worker, manifest) se revisa en cada carga para que lleguen las versiones nuevas.
    setHeaders: (res, file) => {
      res.set('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(web, 'index.html')));
}

app.use(errorHandler);

module.exports = app;
