// Fechas como texto 'YYYY-MM-DD' y meses como 'YYYY-MM'. En MySQL son DATE, que
// Prisma devuelve como Date a las 00:00 UTC: toDate/fromDate hacen la conversión.

const pad = (n) => String(n).padStart(2, '0');

function toDate(s) {
  return new Date(`${s}T00:00:00.000Z`);
}

function fromDate(d) {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

const monthOf = (date) => date.slice(0, 7);

// Un día del mes limitado al largo del mes: un cierre "el 31" en febrero cae el 28 o 29.
function dayInMonth(ym, day) {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${pad(Math.min(day, daysInMonth(y, m)))}`;
}

function addMonthsToDate(date, n) {
  return dayInMonth(addMonths(monthOf(date), n), Number(date.slice(8, 10)));
}

function nextDay(date) {
  const d = toDate(date);
  d.setUTCDate(d.getUTCDate() + 1);
  return fromDate(d);
}

function lastDayOfMonth(ym) {
  return dayInMonth(ym, 31);
}

// Hoy en la zona horaria del proceso (variable TZ).
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Fechas de cierre y vencimiento del resumen que cierra en el mes `ym`.
// `override` trae las fechas reales que puso el banco, si se cargaron.
function statementDates(card, ym, override) {
  const closingDate = override?.closingDate ?? dayInMonth(ym, card.closingDay);
  let dueDate = override?.dueDate;
  if (!dueDate) {
    // Si el día de vencimiento es posterior al de cierre vence ese mismo mes; si no, el siguiente.
    const dueMonth = card.dueDay > card.closingDay ? ym : addMonths(ym, 1);
    dueDate = dayInMonth(dueMonth, card.dueDay);
  }
  return { month: ym, closingDate, dueDate };
}

// Resumen en el que entra una compra hecha en `date`. `overrides`: mes -> { closingDate, dueDate }.
function statementMonthFor(card, date, overrides = {}) {
  // Se empieza un mes antes: el cierre real del mes anterior puede caer en el mes de la compra.
  let ym = addMonths(monthOf(date), -1);
  for (let i = 0; i < 4; i++) {
    if (date <= statementDates(card, ym, overrides[ym]).closingDate) return ym;
    ym = addMonths(ym, 1);
  }
  return ym;
}

module.exports = {
  toDate,
  fromDate,
  addMonths,
  monthOf,
  dayInMonth,
  addMonthsToDate,
  nextDay,
  lastDayOfMonth,
  today,
  statementDates,
  statementMonthFor,
};
