const {
  addMonths, addMonthsToDate, statementDates, statementMonthFor,
} = require('../../src/utils/dates');
const { splitInstallments } = require('../../src/utils/money');

const card = { closingDay: 25, dueDay: 5 };

describe('resumen de una compra', () => {
  test('antes o el día del cierre entra en el resumen del mes', () => {
    expect(statementMonthFor(card, '2026-03-10')).toBe('2026-03');
    expect(statementMonthFor(card, '2026-03-25')).toBe('2026-03');
  });

  test('después del cierre pasa al resumen siguiente', () => {
    expect(statementMonthFor(card, '2026-03-26')).toBe('2026-04');
    expect(statementMonthFor(card, '2026-12-28')).toBe('2027-01');
  });

  test('un cierre el 31 se ajusta a los meses cortos', () => {
    const c = { closingDay: 31, dueDay: 10 };
    expect(statementDates(c, '2026-02').closingDate).toBe('2026-02-28');
    expect(statementMonthFor(c, '2026-03-01')).toBe('2026-03');
  });

  test('las fechas reales del banco mueven la compra', () => {
    const early = { '2026-03': { closingDate: '2026-03-20', dueDate: '2026-04-01' } };
    expect(statementMonthFor(card, '2026-03-22', early)).toBe('2026-04');
    const late = { '2026-02': { closingDate: '2026-03-02', dueDate: '2026-03-12' } };
    expect(statementMonthFor(card, '2026-03-01', late)).toBe('2026-02');
  });
});

describe('vencimiento', () => {
  test('vence el mes siguiente si el día es anterior al cierre', () => {
    expect(statementDates(card, '2026-03')).toEqual({ month: '2026-03', closingDate: '2026-03-25', dueDate: '2026-04-05' });
  });

  test('vence el mismo mes si el día es posterior al cierre', () => {
    expect(statementDates({ closingDay: 5, dueDay: 20 }, '2026-03').dueDate).toBe('2026-03-20');
  });
});

describe('cuotas y meses', () => {
  test('el resto de centavos va en la primera cuota', () => {
    expect(splitInstallments(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(splitInstallments(9.99, 6).reduce((a, b) => a + b, 0)).toBeCloseTo(9.99, 2);
  });

  test('suma de meses', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28');
  });
});
