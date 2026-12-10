import express from 'express';
import { randomUUID } from 'node:crypto';
import { tx } from './db.js';
import { createAuth } from './auth.js';
import {
  addMonths, addMonthsToDate, monthOf, nextDay, splitInstallments,
  statementDates, statementMonthFor, today,
} from './dates.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (msg) => new HttpError(400, msg);
const notFound = (what) => new HttpError(404, `${what} no encontrado`);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3,4}$/;

function int(v, name, { min = -Infinity, required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw bad(`Falta ${name}`);
    return null;
  }
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw bad(`${name} inválido`);
  return n;
}
function str(v, name, { required = true, re } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw bad(`Falta ${name}`);
    return null;
  }
  const s = String(v).trim();
  if (re && !re.test(s)) throw bad(`${name} inválido`);
  return s;
}
const date = (v, name = 'fecha', opts) => str(v, name, { ...opts, re: DATE_RE });
const month = (v, name = 'mes', opts) => str(v, name, { ...opts, re: MONTH_RE });
const currency = (v, name = 'moneda', opts) =>
  str(v == null ? v : String(v).toUpperCase(), name, { ...opts, re: CURRENCY_RE });

export function createApp(db, { password, secret } = {}) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const auth = createAuth(db, { password, secret });
  app.post('/api/login', auth.login);
  app.post('/api/logout', auth.logout);
  app.get('/api/session', auth.session);
  app.use('/api', auth.require);

  const q = (sql) => db.prepare(sql);

  // ---------- helpers de dominio ----------
  const getSetting = (key) => q('SELECT value FROM settings WHERE key = ?').get(key)?.value;
  const baseCurrency = () => getSetting('base_currency');

  const getAccount = (id) => q('SELECT * FROM accounts WHERE id = ?').get(id) ?? (() => { throw notFound('Cuenta'); })();
  const getCard = (id) => q('SELECT * FROM cards WHERE id = ?').get(id) ?? (() => { throw notFound('Tarjeta'); })();

  function overridesFor(cardId) {
    const rows = q('SELECT month, closing_date, due_date FROM statement_overrides WHERE card_id = ?').all(cardId);
    return Object.fromEntries(rows.map((r) => [r.month, r]));
  }

  // Cotización de una moneda a la base para una fecha: la última conocida hasta esa
  // fecha, o la primera posterior si no hay ninguna anterior.
  function rateFor(cur, onDate) {
    if (cur === baseCurrency()) return 1;
    const r = q('SELECT rate FROM rates WHERE currency = ? AND date <= ? ORDER BY date DESC LIMIT 1').get(cur, onDate)
      ?? q('SELECT rate FROM rates WHERE currency = ? ORDER BY date ASC LIMIT 1').get(cur);
    return r ? r.rate : null;
  }
  function toBase(amount, cur, onDate, missing) {
    const r = rateFor(cur, onDate);
    if (r === null) {
      missing?.add(cur);
      return 0;
    }
    return Math.round(amount * r);
  }

  // Saldo de la cuenta con todos sus movimientos, sin cortar por fecha: así no
  // depende de que el celular y el servidor estén en la misma zona horaria.
  function accountBalance(id) {
    const a = getAccount(id);
    const sum = (sql) => q(sql).get(id).s ?? 0;
    return a.initial_balance
      + sum("SELECT SUM(amount) s FROM transactions WHERE account_id = ? AND kind = 'income'")
      - sum("SELECT SUM(amount) s FROM transactions WHERE account_id = ? AND kind IN ('expense','transfer','card_payment')")
      + sum("SELECT SUM(to_amount) s FROM transactions WHERE to_account_id = ? AND kind = 'transfer'");
  }

  // Saldo de un resumen por moneda: cargos - reintegros - pagos.
  function statementTotals(cardId, ym) {
    const totals = {};
    const t = (c) => (totals[c] ??= { charged: 0, refunded: 0, paid: 0, balance: 0 });
    for (const r of q(`SELECT kind, currency, SUM(amount) s FROM transactions
                       WHERE card_id = ? AND statement_month = ? AND kind IN ('expense','income')
                       GROUP BY kind, currency`).all(cardId, ym)) {
      if (r.kind === 'expense') t(r.currency).charged += r.s;
      else t(r.currency).refunded += r.s;
    }
    for (const r of q(`SELECT to_currency c, SUM(to_amount) s FROM transactions
                       WHERE card_id = ? AND statement_month = ? AND kind = 'card_payment'
                       GROUP BY to_currency`).all(cardId, ym)) {
      t(r.c).paid += r.s;
    }
    for (const v of Object.values(totals)) v.balance = v.charged - v.refunded - v.paid;
    return totals;
  }

  function statementInfo(card, ym, overrides = overridesFor(card.id)) {
    const dates = statementDates(card, ym, overrides[ym]);
    const totals = statementTotals(card.id, ym);
    const now = today();
    const owed = Object.values(totals).some((t) => t.balance > 0);
    const prevClosing = statementDates(card, addMonths(ym, -1), overrides[addMonths(ym, -1)]).closing_date;
    let status;
    if (now <= prevClosing) status = 'future';
    else if (now <= dates.closing_date) status = 'open';
    else if (!owed) status = 'paid';
    else if (now > dates.due_date) status = 'overdue';
    else status = 'closed';
    return { ...dates, totals, status, overridden: Boolean(overrides[ym]) };
  }

  function cardWithUsage(card) {
    const sum = (sql, ...p) => q(sql).get(...p).s ?? 0;
    const used = sum("SELECT SUM(amount) s FROM transactions WHERE card_id = ? AND kind = 'expense' AND currency = ?", card.id, card.currency)
      - sum("SELECT SUM(amount) s FROM transactions WHERE card_id = ? AND kind = 'income' AND currency = ?", card.id, card.currency)
      - sum("SELECT SUM(to_amount) s FROM transactions WHERE card_id = ? AND kind = 'card_payment' AND to_currency = ?", card.id, card.currency);
    const overrides = overridesFor(card.id);
    const current = statementMonthFor(card, today(), overrides);
    // El resumen a pagar es el último cerrado.
    const toPay = addMonths(current, -1);
    return {
      ...card,
      used,
      available: card.credit_limit - used,
      current_statement: statementInfo(card, current, overrides),
      last_statement: statementInfo(card, toPay, overrides),
    };
  }

  // Recalcula el resumen de las compras de una tarjeta desde una fecha.
  function reassignStatements(card, fromDate) {
    const overrides = overridesFor(card.id);
    const rows = q(`SELECT id, date, installment_group, installment_number FROM transactions
                    WHERE card_id = ? AND kind IN ('expense','income')
                      AND (date >= ? OR installment_group IN (
                        SELECT installment_group FROM transactions WHERE card_id = ? AND date >= ? AND installment_group IS NOT NULL))`)
      .all(card.id, fromDate, card.id, fromDate);
    const firstDate = new Map();
    const upd = q('UPDATE transactions SET statement_month = ? WHERE id = ?');
    for (const r of rows) {
      let ym;
      if (r.installment_group) {
        if (!firstDate.has(r.installment_group)) {
          firstDate.set(r.installment_group,
            q('SELECT date FROM transactions WHERE installment_group = ? AND installment_number = 1').get(r.installment_group)?.date ?? r.date);
        }
        ym = addMonths(statementMonthFor(card, firstDate.get(r.installment_group), overrides), r.installment_number - 1);
      } else {
        ym = statementMonthFor(card, r.date, overrides);
      }
      upd.run(ym, r.id);
    }
  }

  // ---------- settings ----------
  app.get('/api/settings', (req, res) => {
    res.json(Object.fromEntries(q('SELECT key, value FROM settings').all().map((r) => [r.key, r.value])));
  });
  app.put('/api/settings', (req, res) => {
    const base = currency(req.body.base_currency, 'moneda base');
    q("UPDATE settings SET value = ? WHERE key = 'base_currency'").run(base);
    res.json({ base_currency: base });
  });

  // ---------- cuentas ----------
  function accountFields(b, partial) {
    const f = {};
    if (!partial || b.name !== undefined) f.name = str(b.name, 'nombre');
    if (!partial || b.type !== undefined) f.type = str(b.type ?? 'bank', 'tipo');
    if (!partial || b.currency !== undefined) f.currency = currency(b.currency);
    if (!partial || b.initial_balance !== undefined) f.initial_balance = int(b.initial_balance ?? 0, 'saldo inicial');
    if (b.color !== undefined) f.color = b.color || null;
    if (b.archived !== undefined) f.archived = b.archived ? 1 : 0;
    return f;
  }
  function insert(table, f) {
    const keys = Object.keys(f);
    const r = q(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(f));
    return Number(r.lastInsertRowid);
  }
  function update(table, id, f) {
    const keys = Object.keys(f);
    if (!keys.length) return;
    q(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(f), id);
  }

  app.get('/api/accounts', (req, res) => {
    const rows = q('SELECT * FROM accounts ORDER BY archived, name').all();
    res.json(rows.map((a) => ({ ...a, balance: accountBalance(a.id) })));
  });
  app.post('/api/accounts', (req, res) => {
    const id = insert('accounts', accountFields(req.body));
    res.status(201).json({ ...getAccount(id), balance: accountBalance(id) });
  });
  app.put('/api/accounts/:id', (req, res) => {
    const id = int(req.params.id, 'id');
    getAccount(id);
    const f = accountFields(req.body, true);
    if (f.currency && q('SELECT 1 FROM transactions WHERE account_id = ? OR to_account_id = ? LIMIT 1').get(id, id)) {
      if (f.currency !== getAccount(id).currency) throw bad('No se puede cambiar la moneda de una cuenta con movimientos');
    }
    update('accounts', id, f);
    res.json({ ...getAccount(id), balance: accountBalance(id) });
  });
  app.delete('/api/accounts/:id', (req, res) => {
    q('DELETE FROM accounts WHERE id = ?').run(int(req.params.id, 'id'));
    res.status(204).end();
  });

  // ---------- tarjetas ----------
  function cardFields(b, partial) {
    const f = {};
    if (!partial || b.name !== undefined) f.name = str(b.name, 'nombre');
    if (!partial || b.currency !== undefined) f.currency = currency(b.currency ?? baseCurrency());
    if (!partial || b.credit_limit !== undefined) f.credit_limit = int(b.credit_limit ?? 0, 'límite', { min: 0 });
    if (!partial || b.closing_day !== undefined) f.closing_day = int(b.closing_day, 'día de cierre', { min: 1 });
    if (!partial || b.due_day !== undefined) f.due_day = int(b.due_day, 'día de vencimiento', { min: 1 });
    if (f.closing_day > 31 || f.due_day > 31) throw bad('El día debe estar entre 1 y 31');
    if (b.pay_account_id !== undefined) f.pay_account_id = int(b.pay_account_id, 'cuenta de pago', { required: false });
    if (b.color !== undefined) f.color = b.color || null;
    if (b.archived !== undefined) f.archived = b.archived ? 1 : 0;
    return f;
  }

  app.get('/api/cards', (req, res) => {
    res.json(q('SELECT * FROM cards ORDER BY archived, name').all().map(cardWithUsage));
  });
  app.post('/api/cards', (req, res) => {
    const id = insert('cards', cardFields(req.body));
    res.status(201).json(cardWithUsage(getCard(id)));
  });
  app.put('/api/cards/:id', (req, res) => {
    const id = int(req.params.id, 'id');
    const before = getCard(id);
    const f = cardFields(req.body, true);
    tx(db, () => {
      update('cards', id, f);
      const card = getCard(id);
      if (card.closing_day !== before.closing_day) {
        // Solo se mueven las compras del resumen abierto en adelante.
        const overrides = overridesFor(id);
        const open = statementMonthFor(before, today(), overrides);
        const lastClosing = statementDates(before, addMonths(open, -1), overrides[addMonths(open, -1)]).closing_date;
        reassignStatements(card, nextDay(lastClosing));
      }
    });
    res.json(cardWithUsage(getCard(id)));
  });
  app.delete('/api/cards/:id', (req, res) => {
    q('DELETE FROM cards WHERE id = ?').run(int(req.params.id, 'id'));
    res.status(204).end();
  });

  app.get('/api/cards/:id/statements', (req, res) => {
    const card = getCard(int(req.params.id, 'id'));
    const overrides = overridesFor(card.id);
    const current = statementMonthFor(card, today(), overrides);
    const range = q(`SELECT MIN(statement_month) lo, MAX(statement_month) hi FROM transactions WHERE card_id = ?`).get(card.id);
    const lo = range.lo && range.lo < current ? range.lo : current;
    const hi = range.hi && range.hi > current ? range.hi : current;
    const months = [];
    for (let m = hi; m >= lo; m = addMonths(m, -1)) months.push(m);
    res.json(months.map((m) => statementInfo(card, m, overrides)));
  });

  app.get('/api/cards/:id/statements/:month', (req, res) => {
    const card = getCard(int(req.params.id, 'id'));
    const ym = month(req.params.month);
    const items = q(`SELECT t.*, c.name category_name, c.color category_color FROM transactions t
                     LEFT JOIN categories c ON c.id = t.category_id
                     WHERE t.card_id = ? AND t.statement_month = ? AND t.kind IN ('expense','income')
                     ORDER BY t.date, t.id`).all(card.id, ym);
    const payments = q(`SELECT t.*, a.name account_name FROM transactions t
                        LEFT JOIN accounts a ON a.id = t.account_id
                        WHERE t.card_id = ? AND t.statement_month = ? AND t.kind = 'card_payment'
                        ORDER BY t.date`).all(card.id, ym);
    res.json({ card, ...statementInfo(card, ym), items, payments });
  });

  // Fechas reales de cierre y vencimiento de un resumen.
  app.put('/api/cards/:id/statements/:month', (req, res) => {
    const card = getCard(int(req.params.id, 'id'));
    const ym = month(req.params.month);
    const closing = date(req.body.closing_date, 'fecha de cierre', { required: false });
    const due = date(req.body.due_date, 'fecha de vencimiento', { required: false });
    tx(db, () => {
      if (!closing && !due) {
        q('DELETE FROM statement_overrides WHERE card_id = ? AND month = ?').run(card.id, ym);
      } else {
        q(`INSERT INTO statement_overrides (card_id, month, closing_date, due_date) VALUES (?, ?, ?, ?)
           ON CONFLICT (card_id, month) DO UPDATE SET closing_date = excluded.closing_date, due_date = excluded.due_date`)
          .run(card.id, ym, closing, due);
      }
      reassignStatements(card, `${addMonths(ym, -2)}-01`);
    });
    res.json(statementInfo(card, ym));
  });

  // ---------- categorías ----------
  app.get('/api/categories', (req, res) => {
    res.json(q('SELECT * FROM categories ORDER BY archived, kind, name').all());
  });
  app.post('/api/categories', (req, res) => {
    const kind = str(req.body.kind, 'tipo');
    if (!['expense', 'income'].includes(kind)) throw bad('tipo inválido');
    const id = insert('categories', { name: str(req.body.name, 'nombre'), kind, color: req.body.color || null });
    res.status(201).json(q('SELECT * FROM categories WHERE id = ?').get(id));
  });
  app.put('/api/categories/:id', (req, res) => {
    const id = int(req.params.id, 'id');
    const f = {};
    if (req.body.name !== undefined) f.name = str(req.body.name, 'nombre');
    if (req.body.color !== undefined) f.color = req.body.color || null;
    if (req.body.archived !== undefined) f.archived = req.body.archived ? 1 : 0;
    update('categories', id, f);
    res.json(q('SELECT * FROM categories WHERE id = ?').get(id) ?? (() => { throw notFound('Categoría'); })());
  });
  app.delete('/api/categories/:id', (req, res) => {
    q('DELETE FROM categories WHERE id = ?').run(int(req.params.id, 'id'));
    res.status(204).end();
  });

  // ---------- movimientos ----------
  const TX_SELECT = `SELECT t.*, c.name category_name, c.color category_color,
      a.name account_name, ta.name to_account_name, k.name card_name
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN accounts a ON a.id = t.account_id
    LEFT JOIN accounts ta ON ta.id = t.to_account_id
    LEFT JOIN cards k ON k.id = t.card_id`;

  app.get('/api/transactions', (req, res) => {
    const where = [];
    const params = [];
    const m = month(req.query.month, 'mes', { required: false });
    if (m) { where.push("t.date BETWEEN ? AND ?"); params.push(`${m}-01`, `${m}-31`); }
    const from = date(req.query.from, 'desde', { required: false });
    if (from) { where.push('t.date >= ?'); params.push(from); }
    const to = date(req.query.to, 'hasta', { required: false });
    if (to) { where.push('t.date <= ?'); params.push(to); }
    const acc = int(req.query.account_id, 'cuenta', { required: false });
    if (acc) { where.push('(t.account_id = ? OR t.to_account_id = ?)'); params.push(acc, acc); }
    const card = int(req.query.card_id, 'tarjeta', { required: false });
    if (card) { where.push('t.card_id = ?'); params.push(card); }
    const cat = int(req.query.category_id, 'categoría', { required: false });
    if (cat) { where.push('t.category_id = ?'); params.push(cat); }
    if (req.query.kind) { where.push('t.kind = ?'); params.push(String(req.query.kind)); }
    if (req.query.q) { where.push('(t.description LIKE ? OR t.notes LIKE ?)'); params.push(`%${req.query.q}%`, `%${req.query.q}%`); }
    const sql = `${TX_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.date DESC, t.id DESC LIMIT 2000`;
    res.json(q(sql).all(...params));
  });

  app.post('/api/transactions', (req, res) => {
    const ids = createTransaction(req.body);
    res.status(201).json(ids.map((id) => q(`${TX_SELECT} WHERE t.id = ?`).get(id)));
  });

  function createTransaction(b) {
    const kind = str(b.kind, 'tipo');
    const base = {
      kind,
      date: date(b.date ?? today()),
      description: str(b.description, 'descripción', { required: false }) ?? '',
      amount: int(b.amount, 'monto', { min: 1 }),
      notes: str(b.notes, 'notas', { required: false }),
    };
    const accountId = int(b.account_id, 'cuenta', { required: false });
    const cardId = int(b.card_id, 'tarjeta', { required: false });

    if (kind === 'expense' || kind === 'income') {
      if (Boolean(accountId) === Boolean(cardId)) throw bad('Elegí una cuenta o una tarjeta');
      base.category_id = int(b.category_id, 'categoría', { required: false });
      if (accountId) {
        base.account_id = accountId;
        base.currency = getAccount(accountId).currency;
        return [insert('transactions', base)];
      }
      const card = getCard(cardId);
      base.card_id = cardId;
      base.currency = currency(b.currency ?? card.currency);
      const n = int(b.installments ?? 1, 'cuotas', { min: 1 });
      if (n > 1 && kind !== 'expense') throw bad('Solo las compras pueden ir en cuotas');
      const first = month(b.statement_month, 'resumen', { required: false })
        ?? statementMonthFor(card, base.date, overridesFor(cardId));
      if (n === 1) return [insert('transactions', { ...base, statement_month: first })];
      // `amount` es el total de la compra; se reparte en n cuotas.
      const group = randomUUID();
      const parts = splitInstallments(base.amount, n);
      return tx(db, () => parts.map((amount, i) => insert('transactions', {
        ...base,
        amount,
        date: addMonthsToDate(base.date, i),
        statement_month: addMonths(first, i),
        installment_group: group,
        installment_number: i + 1,
        installment_total: n,
      })));
    }

    if (kind === 'transfer') {
      const from = getAccount(int(b.account_id, 'cuenta de origen'));
      const to = getAccount(int(b.to_account_id, 'cuenta de destino'));
      if (from.id === to.id) throw bad('Las cuentas deben ser distintas');
      const toAmount = from.currency === to.currency
        ? base.amount
        : int(b.to_amount, 'monto recibido', { min: 1 });
      return [insert('transactions', {
        ...base, account_id: from.id, currency: from.currency,
        to_account_id: to.id, to_amount: toAmount, to_currency: to.currency,
      })];
    }

    if (kind === 'card_payment') {
      const from = getAccount(int(b.account_id, 'cuenta'));
      const card = getCard(int(b.card_id, 'tarjeta'));
      const toCurrency = currency(b.to_currency ?? card.currency, 'moneda del resumen');
      const toAmount = toCurrency === from.currency ? base.amount : int(b.to_amount, 'monto acreditado', { min: 1 });
      return [insert('transactions', {
        ...base, account_id: from.id, currency: from.currency, card_id: card.id,
        to_amount: toAmount, to_currency: toCurrency,
        statement_month: month(b.statement_month, 'resumen'),
        description: base.description || `Pago ${card.name}`,
      })];
    }

    throw bad('tipo inválido');
  }

  app.put('/api/transactions/:id', (req, res) => {
    const id = int(req.params.id, 'id');
    const t = q('SELECT * FROM transactions WHERE id = ?').get(id) ?? (() => { throw notFound('Movimiento'); })();
    const b = req.body;
    const f = {};
    if (b.description !== undefined) f.description = str(b.description, 'descripción', { required: false }) ?? '';
    if (b.notes !== undefined) f.notes = str(b.notes, 'notas', { required: false });
    if (b.category_id !== undefined) f.category_id = int(b.category_id, 'categoría', { required: false });
    if (b.amount !== undefined) f.amount = int(b.amount, 'monto', { min: 1 });
    if (b.to_amount !== undefined && t.to_amount !== null) f.to_amount = int(b.to_amount, 'monto recibido', { min: 1 });
    if (b.date !== undefined) f.date = date(b.date);
    if (b.statement_month !== undefined && t.card_id) f.statement_month = month(b.statement_month);
    if (f.date && t.card_id && !t.installment_group && t.kind !== 'card_payment' && !f.statement_month) {
      f.statement_month = statementMonthFor(getCard(t.card_id), f.date, overridesFor(t.card_id));
    }
    // Mismo monto en ambas monedas iguales.
    if (f.amount && t.to_amount !== null && t.currency === t.to_currency && f.to_amount === undefined) f.to_amount = f.amount;

    const scope = req.query.scope === 'group' && t.installment_group ? 'group' : 'one';
    tx(db, () => {
      if (scope === 'group') {
        // En todo el grupo solo se cambian datos descriptivos.
        const shared = {};
        for (const k of ['description', 'notes', 'category_id']) if (k in f) shared[k] = f[k];
        const keys = Object.keys(shared);
        if (keys.length) {
          q(`UPDATE transactions SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE installment_group = ?`)
            .run(...Object.values(shared), t.installment_group);
        }
        for (const k of keys) delete f[k];
      }
      update('transactions', id, f);
    });
    res.json(q(`${TX_SELECT} WHERE t.id = ?`).get(id));
  });

  app.delete('/api/transactions/:id', (req, res) => {
    const id = int(req.params.id, 'id');
    const t = q('SELECT * FROM transactions WHERE id = ?').get(id);
    if (t?.installment_group && req.query.scope === 'group') {
      q('DELETE FROM transactions WHERE installment_group = ?').run(t.installment_group);
    } else {
      q('DELETE FROM transactions WHERE id = ?').run(id);
    }
    res.status(204).end();
  });

  // ---------- cotizaciones ----------
  app.get('/api/rates', (req, res) => {
    res.json(q('SELECT * FROM rates ORDER BY date DESC, currency LIMIT 500').all());
  });
  app.post('/api/rates', (req, res) => {
    const cur = currency(req.body.currency);
    const d = date(req.body.date ?? today());
    const rate = Number(req.body.rate);
    if (!(rate > 0)) throw bad('cotización inválida');
    q(`INSERT INTO rates (currency, date, rate) VALUES (?, ?, ?)
       ON CONFLICT (currency, date) DO UPDATE SET rate = excluded.rate`).run(cur, d, rate);
    res.status(201).json({ currency: cur, date: d, rate });
  });
  app.delete('/api/rates/:currency/:date', (req, res) => {
    q('DELETE FROM rates WHERE currency = ? AND date = ?').run(req.params.currency, req.params.date);
    res.status(204).end();
  });

  // ---------- resumen ----------
  app.get('/api/summary', (req, res) => {
    const m = month(req.query.month ?? monthOf(today()));
    const base = baseCurrency();
    const missing = new Set();
    const now = today();

    const accounts = q('SELECT * FROM accounts WHERE archived = 0 ORDER BY name').all().map((a) => {
      const balance = accountBalance(a.id);
      return { ...a, balance, balance_base: toBase(balance, a.currency, now, missing) };
    });
    const cards = q('SELECT * FROM cards WHERE archived = 0 ORDER BY name').all().map(cardWithUsage);

    const rows = q(`SELECT t.kind, t.amount, t.currency, t.date, t.category_id, c.name category_name, c.color category_color
                    FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
                    WHERE t.kind IN ('expense','income') AND t.date BETWEEN ? AND ?`).all(`${m}-01`, `${m}-31`);
    let income = 0;
    let expense = 0;
    const byCat = new Map();
    for (const r of rows) {
      const v = toBase(r.amount, r.currency, r.date, missing);
      if (r.kind === 'income') { income += v; continue; }
      expense += v;
      const key = r.category_id ?? 0;
      const c = byCat.get(key) ?? { category_id: r.category_id, name: r.category_name ?? 'Sin categoría', color: r.category_color ?? '#94a3b8', total: 0 };
      c.total += v;
      byCat.set(key, c);
    }

    // Deuda de tarjetas: saldo de todos los resúmenes, convertido a la base.
    let cardDebt = 0;
    for (const r of q(`SELECT currency c, SUM(CASE kind WHEN 'expense' THEN amount ELSE -amount END) s FROM transactions
                       WHERE card_id IS NOT NULL AND kind IN ('expense','income') GROUP BY currency`).all()) {
      cardDebt += toBase(r.s, r.c, now, missing);
    }
    for (const r of q(`SELECT to_currency c, SUM(to_amount) s FROM transactions WHERE kind = 'card_payment' GROUP BY to_currency`).all()) {
      cardDebt -= toBase(r.s, r.c, now, missing);
    }

    const assets = accounts.reduce((s, a) => s + a.balance_base, 0);
    res.json({
      month: m,
      base_currency: base,
      accounts,
      cards,
      assets,
      card_debt: cardDebt,
      net_worth: assets - cardDebt,
      income,
      expense,
      by_category: [...byCat.values()].sort((a, b) => b.total - a.total),
      missing_rates: [...missing],
    });
  });

  // ---------- exportación ----------
  app.get('/api/export.csv', (req, res) => {
    const rows = q(`${TX_SELECT} ORDER BY t.date, t.id`).all();
    const cols = ['date', 'kind', 'description', 'amount', 'currency', 'account_name', 'card_name', 'statement_month',
      'installment_number', 'installment_total', 'category_name', 'to_account_name', 'to_amount', 'to_currency', 'notes'];
    const esc = (v) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const money = new Set(['amount', 'to_amount']);
    const lines = [cols.join(',')].concat(rows.map((r) =>
      cols.map((c) => esc(money.has(c) && r[c] !== null ? (r[c] / 100).toFixed(2) : r[c])).join(',')));
    res.type('text/csv').attachment(`finanzas-${today()}.csv`).send(lines.join('\n'));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status ?? (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Error interno' : err.message });
  });

  return app;
}
