// Precios de mercado desde APIs públicas sin clave, para actualizar el patrimonio solo.
// - Cripto: CoinGecko (precio en la moneda del bien: USD, ARS, EUR...).
// - Acciones, CEDEARs y bonos: data912.com. En pesos: panel argentino de acciones,
//   CEDEARs y bonos (AAPL, GGAL, AL30). En dólares: la acción en EE.UU. con ese ticker
//   (MELI); el CEDEAR en dólares se pide con su ticker con "D" (MELID). Si no hay acción
//   en EE.UU. (ETFs como SPY) se usa el CEDEAR en dólares. Los bonos en dólares van con
//   "D" (AL30 → AL30D) y cotizan cada 100 nominales: se guarda el precio de 1.
// Caché en memoria por URL. En los tests no se sale a internet salvo que el test
// configure las URLs (PRICES_CRYPTO_URL / PRICES_MARKET_URL).

const cryptoUrl = () => process.env.PRICES_CRYPTO_URL || 'https://api.coingecko.com/api/v3';
const marketUrl = () => process.env.PRICES_MARKET_URL || 'https://data912.com';
const offline = () => process.env.NODE_ENV === 'test' && !process.env.PRICES_CRYPTO_URL && !process.env.PRICES_MARKET_URL;

const TTL = 10 * 60 * 1000;
const RETRY_AFTER = 60 * 1000;
const cache = new Map(); // url -> { data, fetchedAt, triedAt }

// Tipos de bien que se pueden actualizar solos (con ticker y cantidad).
const AUTO_TYPES = ['crypto', 'stock', 'bond'];

async function getJson(url) {
  const hit = cache.get(url);
  const now = Date.now();
  if (hit?.data && now - hit.fetchedAt < TTL) return hit.data;
  if (hit && now - hit.triedAt < RETRY_AFTER) return hit.data ?? null;
  const entry = { data: hit?.data ?? null, fetchedAt: hit?.fetchedAt ?? 0, triedAt: now };
  cache.set(url, entry);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    entry.data = await res.json();
    entry.fetchedAt = now;
  } catch {
    // Queda lo último que se trajo (o null).
  }
  return entry.data;
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// --- Cripto -------------------------------------------------------------------

// Los más comunes, para no tener que buscarlos.
const COINS = {
  BTC: 'bitcoin', ETH: 'ethereum', USDT: 'tether', USDC: 'usd-coin', DAI: 'dai', SOL: 'solana',
  BNB: 'binancecoin', XRP: 'ripple', ADA: 'cardano', DOGE: 'dogecoin', DOT: 'polkadot',
  MATIC: 'matic-network', POL: 'polygon-ecosystem-token', LTC: 'litecoin', TRX: 'tron',
  AVAX: 'avalanche-2', LINK: 'chainlink', TON: 'the-open-network', SHIB: 'shiba-inu', XLM: 'stellar',
};
// Las estables se cotizan contra el dólar.
const VS = { USDT: 'usd', USDC: 'usd', DAI: 'usd' };

async function coinId(symbol) {
  if (COINS[symbol]) return COINS[symbol];
  const r = await getJson(`${cryptoUrl()}/search?query=${encodeURIComponent(symbol)}`);
  const coins = Array.isArray(r?.coins) ? r.coins : [];
  // El de mayor capitalización con ese símbolo exacto (la búsqueda ya viene ordenada).
  return (coins.find((c) => String(c.symbol).toUpperCase() === symbol) ?? null)?.id ?? null;
}

async function cryptoQuote(ticker, currency) {
  const id = await coinId(ticker);
  if (!id) return null;
  const vs = VS[currency] ?? currency.toLowerCase();
  const r = await getJson(`${cryptoUrl()}/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=${vs}`);
  const price = num(r?.[id]?.[vs]);
  return price ? { price, source: 'CoinGecko', label: `${ticker} en CoinGecko` } : null;
}

// --- Acciones, CEDEARs y bonos ------------------------------------------------

async function panel(name) {
  const rows = await getJson(`${marketUrl()}/live/${name}`);
  return Array.isArray(rows) ? rows : [];
}

// Último precio (o el punto medio entre compra y venta si todavía no operó).
function lastPrice(row) {
  if (!row) return null;
  const mid = num(row.px_bid) && num(row.px_ask) ? (row.px_bid + row.px_ask) / 2 : null;
  return num(row.c) ?? mid;
}

async function marketQuote(type, ticker, currency) {
  const find = async (name, symbol) => (await panel(name)).find((r) => String(r.symbol).toUpperCase() === symbol);
  const per = type === 'bond' ? 100 : 1;
  const local = type === 'bond' ? ['arg_bonds'] : ['arg_stocks', 'arg_cedears'];
  const LABELS = { arg_stocks: 'Acción en BYMA', arg_cedears: 'CEDEAR', arg_bonds: 'Bono', usa_stocks: 'Acción en EE.UU.' };
  let row = null;
  let where = null;
  const look = async (name, symbol) => {
    if (row) return;
    row = await find(name, symbol);
    if (row) where = name;
  };
  if (currency === 'ARS') {
    for (const name of local) await look(name, ticker);
  } else if (currency === 'USD') {
    // Primero la acción en EE.UU. (quien la tiene en dólares suele tener la acción, no el CEDEAR).
    if (type !== 'bond') await look('usa_stocks', ticker);
    // El ticker en dólares del panel argentino tal cual (MELID, AL30D)...
    if (ticker.endsWith('D')) for (const name of local) await look(name, ticker);
    // ...o con la "D" agregada (bonos, y ETFs que no están en EE.UU. como SPY → SPYD).
    for (const name of local) await look(name, `${ticker}D`);
  }
  const price = lastPrice(row);
  if (!price) return null;
  const label = `${LABELS[where]} ${row.symbol}${type === 'bond' ? ' (precio cada 100, se guarda el de 1)' : ''}`;
  return { price: price / per, source: 'data912', label };
}

// Precio de 1 unidad de un bien en su moneda, o null si no se encuentra.
async function quote({ type, ticker, currency }) {
  if (offline() || !ticker || !currency) return null;
  const t = String(ticker).trim().toUpperCase();
  const cur = String(currency).toUpperCase();
  if (!t) return null;
  try {
    if (type === 'crypto') return await cryptoQuote(t, cur);
    if (type === 'stock' || type === 'bond') return await marketQuote(type, t, cur);
  } catch {
    // Sin precio: se deja el que tenía.
  }
  return null;
}

// Para los tests.
function clearCache() {
  cache.clear();
}

module.exports = { AUTO_TYPES, quote, clearCache };
