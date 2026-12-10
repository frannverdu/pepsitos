import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { addMonths, statementMonthFor, today } from '../src/dates.js';

let server;
let base;
let cookie = '';

async function api(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  const app = createApp(openDb(':memory:'), { password: 'secreta' });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('pide login y rechaza contraseña incorrecta', async () => {
  assert.equal((await api('GET', '/api/accounts')).status, 401);
  assert.equal((await api('POST', '/api/login', { password: 'mal' })).status, 401);
  assert.equal((await api('POST', '/api/login', { password: 'secreta' })).status, 200);
  assert.equal((await api('GET', '/api/accounts')).status, 200);
});

test('flujo completo: cuentas, tarjeta en cuotas y en dólares, pago y resumen', async () => {
  const ars = (await api('POST', '/api/accounts', { name: 'Banco', currency: 'ARS', initial_balance: 100_000_00 })).body;
  const usd = (await api('POST', '/api/accounts', { name: 'Ahorro USD', currency: 'usd', initial_balance: 500_00 })).body;
  assert.equal(usd.currency, 'USD');

  const cats = (await api('GET', '/api/categories')).body;
  const sup = cats.find((c) => c.name === 'Supermercado');
  const subs = cats.find((c) => c.name === 'Suscripciones');

  const d = today();
  await api('POST', '/api/transactions', { kind: 'expense', account_id: ars.id, amount: 20_000_00, category_id: sup.id, date: d });

  const card = (await api('POST', '/api/cards', {
    name: 'Visa', currency: 'ARS', credit_limit: 1_000_000_00, closing_day: 25, due_day: 5, pay_account_id: ars.id,
  })).body;

  // Compra de $90.000 en 3 cuotas.
  const parts = (await api('POST', '/api/transactions', {
    kind: 'expense', card_id: card.id, amount: 90_000_00, installments: 3, description: 'Heladera', date: d,
  })).body;
  assert.equal(parts.length, 3);
  assert.deepEqual(parts.map((p) => p.amount), [30_000_00, 30_000_00, 30_000_00]);
  const first = statementMonthFor(card, d);
  assert.deepEqual(parts.map((p) => p.statement_month), [first, addMonths(first, 1), addMonths(first, 2)]);

  // Suscripción en dólares en la misma tarjeta.
  await api('POST', '/api/transactions', {
    kind: 'expense', card_id: card.id, amount: 10_99, currency: 'USD', category_id: subs.id, description: 'Spotify', date: d,
  });

  const list = (await api('GET', `/api/cards/${card.id}/statements`)).body;
  assert.equal(list.find((x) => x.month === first).status, 'open');
  assert.equal(list.find((x) => x.month === addMonths(first, 1)).status, 'future');

  let st = (await api('GET', `/api/cards/${card.id}/statements/${first}`)).body;
  assert.equal(st.items.length, 2);
  assert.equal(st.totals.ARS.balance, 30_000_00);
  assert.equal(st.totals.USD.balance, 10_99);

  // Pago: pesos desde Banco y dólares desde la cuenta en USD.
  await api('POST', '/api/transactions', { kind: 'card_payment', account_id: ars.id, card_id: card.id, statement_month: first, amount: 30_000_00, date: d });
  await api('POST', '/api/transactions', { kind: 'card_payment', account_id: usd.id, card_id: card.id, statement_month: first, amount: 10_99, to_currency: 'USD', date: d });
  st = (await api('GET', `/api/cards/${card.id}/statements/${first}`)).body;
  assert.equal(st.totals.ARS.balance, 0);
  assert.equal(st.totals.USD.balance, 0);

  const accounts = (await api('GET', '/api/accounts')).body;
  assert.equal(accounts.find((a) => a.id === ars.id).balance, 100_000_00 - 20_000_00 - 30_000_00);
  assert.equal(accounts.find((a) => a.id === usd.id).balance, 500_00 - 10_99);

  // Límite disponible: quedan 2 cuotas sin pagar.
  const c = (await api('GET', '/api/cards')).body[0];
  assert.equal(c.used, 60_000_00);

  // Transferencia con cambio de moneda: compro 100 USD con 120.000 ARS.
  await api('POST', '/api/transactions', { kind: 'transfer', account_id: ars.id, to_account_id: usd.id, amount: 120_000_00, to_amount: 100_00, date: d });
  const after = (await api('GET', '/api/accounts')).body;
  assert.equal(after.find((a) => a.id === usd.id).balance, 500_00 - 10_99 + 100_00);

  // Resumen con cotización.
  await api('POST', '/api/rates', { currency: 'USD', date: d, rate: 1200 });
  const sum = (await api('GET', '/api/summary')).body;
  assert.deepEqual(sum.missing_rates, []);
  assert.equal(sum.by_category.find((x) => x.name === 'Suscripciones').total, 10_99 * 1200);

  // Borrar toda la compra en cuotas: el pago ya hecho queda como saldo a favor.
  await api('DELETE', `/api/transactions/${parts[1].id}?scope=group`);
  assert.equal((await api('GET', '/api/cards')).body[0].used, -30_000_00);
});

test('fechas reales del resumen reacomodan compras', async () => {
  const card = (await api('POST', '/api/cards', { name: 'Master', currency: 'ARS', closing_day: 25, due_day: 5 })).body;
  const t = (await api('POST', '/api/transactions', { kind: 'expense', card_id: card.id, amount: 1000, date: '2026-03-22' })).body[0];
  assert.equal(t.statement_month, '2026-03');
  await api('PUT', `/api/cards/${card.id}/statements/2026-03`, { closing_date: '2026-03-20', due_date: '2026-04-01' });
  const st = (await api('GET', `/api/cards/${card.id}/statements/2026-04`)).body;
  assert.equal(st.items[0].id, t.id);
});

test('valida datos', async () => {
  assert.equal((await api('POST', '/api/transactions', { kind: 'expense', amount: 100 })).status, 400);
  assert.equal((await api('POST', '/api/cards', { name: 'X', closing_day: 40, due_day: 5 })).status, 400);
});
