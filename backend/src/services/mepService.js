// Cotización del dólar MEP (bolsa) desde APIs públicas, con caché en memoria.
// - Actual: dolarapi.com (se refresca cada 15 minutos).
// - Historia diaria: argentinadatos.com (se refresca cada 12 horas), para la
//   evolución del patrimonio en dólares mes a mes.
// Si las APIs no responden se usa lo último que se trajo; si nunca se pudo,
// devuelve null y quien llama usa la cotización cargada por el usuario.

const currentUrl = () => process.env.MEP_URL || 'https://dolarapi.com/v1/dolares/bolsa';
const historyUrl = () => process.env.MEP_HISTORY_URL || 'https://api.argentinadatos.com/v1/cotizaciones/dolares/bolsa';
// En los tests no se sale a internet salvo que el test configure la URL.
const offline = () => process.env.NODE_ENV === 'test' && !process.env.MEP_URL;
const CURRENT_TTL = 15 * 60 * 1000;
const HISTORY_TTL = 12 * 60 * 60 * 1000;
const RETRY_AFTER = 2 * 60 * 1000;

let current = null; // { rate, buy, sell, updatedAt, fetchedAt }
let currentTriedAt = 0;
let history = null; // [{ date, rate }] ordenado por fecha
let historyFetchedAt = 0;
let historyTriedAt = 0;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// Se usa el precio de venta (lo que cuesta comprar un dólar).
async function getCurrent() {
  if (offline()) return null;
  const now = Date.now();
  const fresh = current && now - current.fetchedAt < CURRENT_TTL;
  if (fresh || now - currentTriedAt < RETRY_AFTER) return current;
  currentTriedAt = now;
  try {
    const d = await getJson(currentUrl());
    const sell = num(d.venta);
    if (!sell) throw new Error('respuesta sin venta');
    current = { rate: sell, buy: num(d.compra), sell, updatedAt: d.fechaActualizacion ?? new Date().toISOString(), fetchedAt: now };
  } catch {
    // Queda lo último que se trajo (o null).
  }
  return current;
}

async function getHistory() {
  if (offline()) return null;
  const now = Date.now();
  const fresh = history && now - historyFetchedAt < HISTORY_TTL;
  if (fresh || now - historyTriedAt < RETRY_AFTER) return history;
  historyTriedAt = now;
  try {
    const rows = await getJson(historyUrl());
    if (!Array.isArray(rows)) throw new Error('respuesta inválida');
    const list = rows
      .map((r) => ({ date: String(r.fecha ?? '').slice(0, 10), rate: num(r.venta) }))
      .filter((r) => r.rate && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!list.length) throw new Error('sin datos');
    history = list;
    historyFetchedAt = now;
  } catch {
    // Queda la historia anterior (o null).
  }
  return history;
}

// Devuelve una función rateAt(date) con el MEP de esa fecha (el último
// conocido a esa fecha; para hoy, el actual). null si no hay datos.
async function rates() {
  const [cur, hist] = await Promise.all([getCurrent(), getHistory()]);
  function rateAt(date, isToday = false) {
    if (isToday && cur) return cur.rate;
    if (hist?.length) {
      let found = null;
      for (const r of hist) {
        if (r.date > date) break;
        found = r.rate;
      }
      if (found) return found;
      return hist[0].rate;
    }
    return cur?.rate ?? null;
  }
  return { current: cur, rateAt };
}

// Para los tests.
function reset() {
  current = null;
  history = null;
  currentTriedAt = 0;
  historyTriedAt = 0;
  historyFetchedAt = 0;
}

module.exports = { getCurrent, getHistory, rates, reset };
