const fmtCache = new Map();

// Montos en centavos -> texto. Ej: money(123456, 'ARS') = "$ 1.234,56"
export function money(cents, currency = 'ARS', { sign = false } = {}) {
  const key = currency;
  if (!fmtCache.has(key)) {
    let f;
    try {
      f = new Intl.NumberFormat('es-AR', { style: 'currency', currency, minimumFractionDigits: 2 });
    } catch {
      f = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    fmtCache.set(key, f);
  }
  const s = fmtCache.get(key).format((cents ?? 0) / 100);
  return sign && cents > 0 ? `+${s}` : s;
}

// Texto que escribe el usuario -> centavos. Acepta "1.234,56", "1234.56", "1234,5" y "1234".
export function parseMoney(text) {
  let s = String(text ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    s = s.replace(/,/g, '');
  } else if (lastDot !== -1 && s.split('.').length > 2) {
    s = s.replace(/\./g, '');
  } else if (lastDot !== -1 && s.length - lastDot - 1 === 3) {
    // "1.500" se lee como mil quinientos, como se escribe en Argentina.
    s = s.replace('.', '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function centsToInput(cents) {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: false });
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function monthName(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function shortDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y.slice(2)}`;
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export const CURRENCIES = ['ARS', 'USD', 'EUR', 'BRL', 'UYU', 'CLP'];

export const ACCOUNT_TYPES = {
  bank: 'Banco',
  cash: 'Efectivo',
  wallet: 'Billetera virtual',
  investment: 'Inversión',
};

export const STATUS = {
  future: { label: 'Próximo', cls: '' },
  open: { label: 'Abierto', cls: 'tag-blue' },
  closed: { label: 'A pagar', cls: 'tag-amber' },
  overdue: { label: 'Vencido', cls: 'tag-red' },
  paid: { label: 'Pagado', cls: 'tag-green' },
};
