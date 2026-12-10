import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';

const here = dirname(fileURLToPath(import.meta.url));
const dbFile = process.env.DB_FILE ?? join(here, '../../data/finanzas.db');
const port = Number(process.env.PORT ?? 3000);

const db = openDb(dbFile);
const app = createApp(db, {
  password: process.env.APP_PASSWORD,
  secret: process.env.SESSION_SECRET,
});
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

// En producción el mismo servidor sirve la app web compilada.
const web = process.env.WEB_DIR ?? join(here, '../../frontend/dist');
if (existsSync(web)) {
  app.use(express.static(web, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(join(web, 'index.html')));
}

if (!process.env.APP_PASSWORD) {
  console.warn('APP_PASSWORD no está definida: la API queda abierta. Definila antes de publicar la app.');
}
app.listen(port, () => console.log(`Finanzas escuchando en http://localhost:${port} (base: ${dbFile})`));
