// Lee el texto de un resumen de tarjeta argentino (copiado del PDF o del home
// banking) y saca los consumos. Es heurístico: cada banco arma el resumen a su
// manera, así que todo lo que devuelve pasa por una vista previa editable.

const MONTHS = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5,
  jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, set: 9, sept: 9, septiembre: 9, setiembre: 9,
  oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12,
};
const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

// Líneas que no son consumos: pagos, saldos, totales, encabezados.
const SKIP = /\b(su pago|pago en (pesos|d[oó]lares|usd)|pago recibido|saldo (anterior|actual|pendiente)|total (a pagar|consumos|del resumen)|pago m[ií]nimo|l[ií]mite de|tasa nominal|vencimiento|cierre (actual|anterior)|tna|tea|cft)\b/i;

const pad = (n) => String(n).padStart(2, '0');

// Fecha al principio de la línea, en los formatos que usan los bancos:
// 23/10/24, 23-10-2024, 23.10.24, 24-10-23 (año primero), 23 Oct 24, 23-Oct-24, 23/10.
const DATE_RES = [
  { re: new RegExp(`^(\\d{1,2})[\\s\\-./]+(${MONTH_NAMES})\\.?[\\s\\-./]+(\\d{2,4})\\b`, 'i'), fn: (m) => [m[1], MONTHS[m[2].toLowerCase()], m[3]] },
  { re: new RegExp(`^(\\d{2})[\\s\\-./]+(${MONTH_NAMES})\\.?[\\s\\-./]+(\\d{1,2})\\b`, 'i'), fn: (m) => [m[3], MONTHS[m[2].toLowerCase()], m[1]], yearFirst: true },
  { re: new RegExp(`^(\\d{1,2})[\\s\\-./]+(${MONTH_NAMES})\\b\\.?`, 'i'), fn: (m) => [m[1], MONTHS[m[2].toLowerCase()], null] },
  {
    re: /^(\d{1,4})[-./](\d{1,2})[-./](\d{2,4})\b/,
    fn: (m) => (Number(m[1]) > 31 || m[1].length === 4 ? [m[3], m[2], m[1]] : [m[1], m[2], m[3]]),
    // 24-10-03 puede ser 24/10/2003 o 2024-10-03: se usa la más cercana al resumen.
    alt: (m) => (m[1].length === 2 && m[3].length === 2 ? [m[3], m[2], m[1]] : null),
  },
  { re: /^(\d{1,2})[-./](\d{1,2})(?![-./\d])/, fn: (m) => [m[1], m[2], null] },
];

function build(parts, ctx) {
  let [d, mo, y] = parts.map((x) => (x === null ? null : Number(x)));
  if (!mo || mo > 12 || !d || d > 31) return null;
  if (y === null) {
    // Sin año: el del cierre, o el anterior si el mes es posterior al del cierre.
    y = mo > ctx.month ? ctx.year - 1 : ctx.year;
  } else if (y < 100) {
    y += 2000;
  }
  return { date: `${y}-${pad(mo)}-${pad(d)}`, distance: Math.abs((y * 12 + mo) - (ctx.year * 12 + ctx.month)) };
}

function parseDate(line, ctx) {
  for (const { re, fn, alt } of DATE_RES) {
    const m = line.match(re);
    if (!m) continue;
    const options = [build(fn(m), ctx), alt?.(m) && build(alt(m), ctx)].filter(Boolean);
    if (!options.length) continue;
    options.sort((a, b) => a.distance - b.distance);
    return { date: options[0].date, rest: line.slice(m[0].length) };
  }
  return null;
}

// Impuestos y cargos que algunos bancos listan sin fecha: van al cierre del resumen.
const UNDATED = /^(iva|imp(uesto)?\.?|percep|db\.?\s?rg|intereses|comisi[oó]n|sellos|cargo|mantenimiento)/i;

// Montos: 12.345,67 / 12345,67 / -1.234,56 / 1.234,56- (formato argentino) o 1,234.56.
const AMOUNT_RE = /(-?)\s?(?:\$|U\$S|US\$|USD)?\s?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})(-?)(?=\s|$)/gi;

function toNumber(s) {
  // Formato argentino si la coma está al final como separador decimal.
  if (/,\d{2}$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  return Number(s.replace(/,/g, ''));
}

const USD_RE = /\b(usd|u\$s|us\$|d[oó]lares?)\b|u\$s|us\$/i;

function parseLine(raw, ctx) {
  const line = raw.replace(/\s+/g, ' ').trim();
  if (line.length < 6 || SKIP.test(line)) return null;
  let dated = parseDate(line, ctx);
  if (!dated && UNDATED.test(line)) dated = { date: ctx.closingDate, rest: line };
  if (!dated) return null;
  let rest = dated.rest.replace(/^\s*\*?\s*/, '');

  const amounts = [...rest.matchAll(AMOUNT_RE)];
  if (!amounts.length) return null;
  // Si hay dos montos (columnas pesos y dólares), cuenta el último distinto de cero.
  const nonZero = amounts.filter((m) => toNumber(m[2]) !== 0);
  if (!nonZero.length) return null;
  const am = nonZero[nonZero.length - 1];
  const value = toNumber(am[2]);
  const negative = am[1] === '-' || am[3] === '-';
  // Columna de dólares: hay marca USD o el monto está en la segunda de dos columnas.
  const isUsd = USD_RE.test(rest) || (amounts.length >= 2 && am === amounts[amounts.length - 1] && toNumber(amounts[amounts.length - 2][2]) === 0);

  let desc = rest.slice(0, amounts[0].index).trim();
  // Cuotas: "C.03/06", "Cuota 3/6", "03/06".
  let installmentNumber = null;
  let installmentTotal = null;
  const inst = desc.match(/\b(?:c(?:uota)?\.?\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\b(?!.*\b\d{1,2}\s*\/\s*\d{1,2}\b)/i);
  if (inst) {
    const k = Number(inst[1]);
    const n = Number(inst[2]);
    if (k >= 1 && n > 1 && k <= n && n <= 60) {
      installmentNumber = k;
      installmentTotal = n;
      desc = (desc.slice(0, inst.index) + desc.slice(inst.index + inst[0].length)).trim();
    }
  }
  desc = desc
    .replace(USD_RE, '')
    .replace(/\b\d{6,}\b/g, '') // números de cupón o comprobante
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s*\-]+$/, '')
    .trim();
  if (!desc) return null;

  return {
    date: dated.date,
    description: desc.slice(0, 191),
    amount: Math.round(value * 100) / 100,
    currency: isUsd ? 'USD' : ctx.currency,
    kind: negative ? 'refund' : 'expense',
    installmentNumber,
    installmentTotal,
  };
}

// ctx: { statementMonth: 'YYYY-MM', currency: 'ARS' }.
function parse(text, { statementMonth, currency = 'ARS', closingDate }) {
  const [year, month] = statementMonth.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ctx = { year, month, currency, closingDate: closingDate ?? `${statementMonth}-${pad(lastDay)}` };
  const items = [];
  for (const raw of text.split(/\r?\n/)) {
    const item = parseLine(raw, ctx);
    if (item) items.push(item);
  }
  return items;
}

// --- Detección: de qué tarjeta y de qué cierre es el resumen ------------------

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const NOISE = new Set(['tarjeta', 'credito', 'debito', 'banco', 'del', 'de', 'la', 'el', 'mi', 'nueva', 'card']);

// "CIERRE ACTUAL 20/11/26", "Fecha de cierre: 20-Nov-26", "CIERRE 20 NOV 26" (no "cierre anterior").
const CLOSING_RE = new RegExp(
  `cierre(?!\\s+anterior)(?:\\s+actual)?\\s*:?\\s*(\\d{1,2})[\\s\\-./]+(\\d{1,2}|${MONTH_NAMES})\\.?[\\s\\-./]+(\\d{2,4})`,
  'i',
);

function closingDate(text) {
  const m = plain(text).match(CLOSING_RE);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = /^\d+$/.test(m[2]) ? Number(m[2]) : MONTHS[m[2]];
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  if (!mo || mo > 12 || !d || d > 31) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

// La tarjeta cuyo nombre aparece más en el texto ("Visa Galicia" con "VISA" y
// "GALICIA"). Si ninguna aparece o hay empate, null.
function cardFor(text, cards) {
  const words = new Set(plain(text).split(/[^a-z0-9]+/).filter(Boolean));
  const scored = cards.map((c) => {
    const tokens = [...new Set(plain(c.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !NOISE.has(w)))];
    // "Master" en el nombre cuenta con "MASTERCARD" en el resumen, y al revés.
    const hit = (t) => words.has(t) || [...words].some((w) => w.length >= 4 && (w.startsWith(t) || t.startsWith(w)));
    return { card: c, score: tokens.filter(hit).length };
  }).sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score === 0 || scored[1]?.score === scored[0].score) return null;
  return scored[0].card;
}

module.exports = { parse, parseLine, closingDate, cardFor };
