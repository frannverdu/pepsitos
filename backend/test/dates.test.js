import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, addMonthsToDate, splitInstallments, statementDates, statementMonthFor } from '../src/dates.js';

const card = { closing_day: 25, due_day: 5 };

test('compra antes o el día del cierre entra en el resumen del mes', () => {
  assert.equal(statementMonthFor(card, '2026-03-10'), '2026-03');
  assert.equal(statementMonthFor(card, '2026-03-25'), '2026-03');
});

test('compra después del cierre pasa al resumen siguiente', () => {
  assert.equal(statementMonthFor(card, '2026-03-26'), '2026-04');
  assert.equal(statementMonthFor(card, '2026-12-28'), '2027-01');
});

test('cierre el 31 se ajusta a meses cortos', () => {
  const c = { closing_day: 31, due_day: 10 };
  assert.equal(statementDates(c, '2026-02').closing_date, '2026-02-28');
  assert.equal(statementMonthFor(c, '2026-03-01'), '2026-03');
});

test('vencimiento cae el mes siguiente si el día es menor al de cierre', () => {
  assert.deepEqual(statementDates(card, '2026-03'), { month: '2026-03', closing_date: '2026-03-25', due_date: '2026-04-05' });
  const c = { closing_day: 5, due_day: 20 };
  assert.equal(statementDates(c, '2026-03').due_date, '2026-03-20');
});

test('fechas reales del banco mueven la compra de resumen', () => {
  const overrides = { '2026-03': { closing_date: '2026-03-20', due_date: '2026-04-01' } };
  assert.equal(statementMonthFor(card, '2026-03-22', overrides), '2026-04');
  const late = { '2026-02': { closing_date: '2026-03-02', due_date: '2026-03-12' } };
  assert.equal(statementMonthFor(card, '2026-03-01', late), '2026-02');
});

test('cuotas reparten el resto en la primera', () => {
  assert.deepEqual(splitInstallments(10000, 3), [3334, 3333, 3333]);
  assert.equal(splitInstallments(999, 6).reduce((a, b) => a + b), 999);
});

test('suma de meses', () => {
  assert.equal(addMonths('2026-11', 3), '2027-02');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonthsToDate('2026-01-31', 1), '2026-02-28');
});
