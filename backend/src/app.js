require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');

const errorHandler = require('./middleware/errorHandler');

const app = express();

// Detrás del proxy de Railway (o cualquier otro): la IP real viene en X-Forwarded-For.
app.set('trust proxy', 1);
app.use(cors());
// El importador recibe PDF y fotos en base64: necesita un cuerpo más grande.
app.use('/api/import', express.json({ limit: '25mb' }));
app.use(express.json({ limit: '1mb' }));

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
  app.use(express.static(web, { index: false }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(web, 'index.html')));
}

app.use(errorHandler);

module.exports = app;
