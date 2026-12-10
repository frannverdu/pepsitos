import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'bank',          -- bank | cash | wallet | investment
  currency TEXT NOT NULL,
  initial_balance INTEGER NOT NULL DEFAULT 0, -- centavos
  color TEXT,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL,                     -- moneda del límite
  credit_limit INTEGER NOT NULL DEFAULT 0,    -- centavos
  closing_day INTEGER NOT NULL,
  due_day INTEGER NOT NULL,
  pay_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  color TEXT,
  archived INTEGER NOT NULL DEFAULT 0
);

-- Fechas reales de cierre/vencimiento cuando el banco las corre.
CREATE TABLE IF NOT EXISTS statement_overrides (
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  closing_date TEXT,
  due_date TEXT,
  PRIMARY KEY (card_id, month)
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,                         -- expense | income
  color TEXT,
  archived INTEGER NOT NULL DEFAULT 0
);

-- Movimientos. Lado "origen": amount/currency/account_id.
-- Lado "destino": to_amount/to_currency con to_account_id (transferencia) o card_id (pago de tarjeta).
--   expense      : sale de account_id, o se carga en card_id (compra con tarjeta)
--   income       : entra en account_id, o reintegro en card_id
--   transfer     : de account_id a to_account_id (puede cambiar de moneda)
--   card_payment : de account_id al resumen statement_month de card_id
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
  card_id INTEGER REFERENCES cards(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  to_account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
  to_amount INTEGER,
  to_currency TEXT,
  statement_month TEXT,
  installment_group TEXT,
  installment_number INTEGER,
  installment_total INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS tx_date ON transactions(date);
CREATE INDEX IF NOT EXISTS tx_card ON transactions(card_id, statement_month);
CREATE INDEX IF NOT EXISTS tx_group ON transactions(installment_group);

-- Cotizaciones: 1 unidad de currency = rate unidades de la moneda base.
CREATE TABLE IF NOT EXISTS rates (
  currency TEXT NOT NULL,
  date TEXT NOT NULL,
  rate REAL NOT NULL,
  PRIMARY KEY (currency, date)
);
`;

const DEFAULT_CATEGORIES = [
  ['Supermercado', 'expense', '#22c55e'],
  ['Comida afuera', 'expense', '#f97316'],
  ['Transporte', 'expense', '#3b82f6'],
  ['Hogar', 'expense', '#a855f7'],
  ['Servicios', 'expense', '#0ea5e9'],
  ['Suscripciones', 'expense', '#ec4899'],
  ['Salud', 'expense', '#ef4444'],
  ['Entretenimiento', 'expense', '#eab308'],
  ['Ropa', 'expense', '#14b8a6'],
  ['Educación', 'expense', '#6366f1'],
  ['Viajes', 'expense', '#06b6d4'],
  ['Impuestos', 'expense', '#64748b'],
  ['Otros gastos', 'expense', '#94a3b8'],
  ['Sueldo', 'income', '#16a34a'],
  ['Freelance', 'income', '#0d9488'],
  ['Inversiones', 'income', '#2563eb'],
  ['Otros ingresos', 'income', '#84cc16'],
];

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  const hasCategories = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n > 0;
  if (!hasCategories) {
    const ins = db.prepare('INSERT INTO categories (name, kind, color) VALUES (?, ?, ?)');
    for (const c of DEFAULT_CATEGORIES) ins.run(...c);
  }
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('base_currency', 'ARS')").run();
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
