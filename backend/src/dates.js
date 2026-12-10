// Utilidades de fechas y resúmenes de tarjeta. Funciones puras, sin base de datos.
// Fechas como 'YYYY-MM-DD' y meses como 'YYYY-MM'.

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return { y, m };
}

export function formatMonth(y, m) {
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function addMonths(ym, n) {
  const { y, m } = parseMonth(ym);
  const idx = y * 12 + (m - 1) + n;
  return formatMonth(Math.floor(idx / 12), (idx % 12) + 1);
}

export function monthOf(date) {
  return date.slice(0, 7);
}

// Día del mes limitado al largo del mes (un cierre "el 31" en febrero cae el 28/29).
export function dayInMonth(ym, day) {
  const { y, m } = parseMonth(ym);
  const d = Math.min(day, daysInMonth(y, m));
  return `${ym}-${String(d).padStart(2, '0')}`;
}

// Suma n meses a una fecha conservando el día cuando se puede.
export function addMonthsToDate(date, n) {
  const ym = addMonths(monthOf(date), n);
  return dayInMonth(ym, Number(date.slice(8, 10)));
}

// Fechas de cierre y vencimiento de un resumen. El resumen se identifica por el
// mes en que cierra. `override` permite cargar las fechas reales que trae el banco.
export function statementDates(card, ym, override) {
  const closing = override?.closing_date ?? dayInMonth(ym, card.closing_day);
  let due = override?.due_date;
  if (!due) {
    // Si el día de vencimiento es posterior al de cierre, vence ese mismo mes;
    // si no, vence el mes siguiente.
    const dueMonth = card.due_day > card.closing_day ? ym : addMonths(ym, 1);
    due = dayInMonth(dueMonth, card.due_day);
  }
  return { month: ym, closing_date: closing, due_date: due };
}

// Resumen en el que entra una compra hecha en `date`.
// `overrides` es un mapa mes -> { closing_date, due_date }.
export function statementMonthFor(card, date, overrides = {}) {
  let ym = monthOf(date);
  // El cierre del mes anterior puede haberse corrido al mes de la compra
  // (por ejemplo, un cierre real del 2 en lugar del 28), así que se empieza un mes antes.
  ym = addMonths(ym, -1);
  for (let i = 0; i < 4; i++) {
    const { closing_date } = statementDates(card, ym, overrides[ym]);
    if (date <= closing_date) return ym;
    ym = addMonths(ym, 1);
  }
  return ym;
}

// Divide un total en cuotas (en centavos). El resto va en la primera cuota.
export function splitInstallments(totalCents, n) {
  const base = Math.trunc(totalCents / n);
  const rest = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + rest : base));
}

export function nextDay(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Fecha de hoy en la zona horaria del proceso (variable TZ).
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
