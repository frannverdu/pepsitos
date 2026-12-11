const AppError = require('../utils/AppError');
const { toNumber } = require('../utils/money');
const { addMonths, fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const rateService = require('./rateService');
const mepService = require('./mepService');

// Patrimonio (beta): inversiones y bienes que no son cuentas de todos los días.
// Cada cambio de valor deja una valuación con fecha para ver la evolución.

const TYPES = ['fci', 'crypto', 'stock', 'bond', 'fixed_term', 'real_estate', 'vehicle', 'other'];

const round2 = (n) => Math.round(n * 100) / 100;

function serialize(a) {
  const value = toNumber(a.value);
  const invested = toNumber(a.invested);
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    currency: a.currency,
    quantity: toNumber(a.quantity),
    unitPrice: toNumber(a.unitPrice),
    value,
    invested,
    gain: invested === null ? null : round2(value - invested),
    gainPct: invested ? round2(((value - invested) / invested) * 100) : null,
    ticker: a.ticker,
    note: a.note,
    archived: a.archived,
    updatedAt: a.updatedAt,
    valuations: a.valuations?.map((v) => ({
      date: fromDate(v.date),
      value: toNumber(v.value),
      quantity: toNumber(v.quantity),
      unitPrice: toNumber(v.unitPrice),
    })),
  };
}

async function getOwned(prisma, userId, id) {
  const a = await prisma.asset.findFirst({ where: { id, userId } });
  if (!a) throw new AppError('Bien no encontrado', 404);
  return a;
}

// Con cantidad y precio el valor se calcula; si no, se usa el valor cargado.
function computeValue(d, current = {}) {
  const quantity = d.quantity !== undefined ? d.quantity : toNumber(current.quantity);
  const unitPrice = d.unitPrice !== undefined ? d.unitPrice : toNumber(current.unitPrice);
  if (quantity !== null && quantity !== undefined && unitPrice !== null && unitPrice !== undefined
    && (d.quantity !== undefined || d.unitPrice !== undefined) && d.value === undefined) {
    return round2(quantity * unitPrice);
  }
  return d.value;
}

async function snapshot(db, asset, date = today()) {
  const data = { value: asset.value, quantity: asset.quantity, unitPrice: asset.unitPrice };
  await db.assetValuation.upsert({
    where: { assetId_date: { assetId: asset.id, date: toDate(date) } },
    create: { assetId: asset.id, date: toDate(date), ...data },
    update: data,
  });
}

async function list(prisma, userId) {
  const rows = await prisma.asset.findMany({ where: { userId }, orderBy: [{ archived: 'asc' }, { type: 'asc' }, { name: 'asc' }] });
  return rows.map(serialize);
}

async function get(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  return serialize(await prisma.asset.findUnique({
    where: { id },
    include: { valuations: { orderBy: { date: 'desc' }, take: 120 } },
  }));
}

function clean(d) {
  const out = { ...d };
  for (const k of ['ticker', 'note']) if (out[k] === '') out[k] = null;
  delete out.date;
  return out;
}

async function create(prisma, userId, data) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const value = computeValue(data);
  if (value === undefined || value === null) throw new AppError('Cargá el valor, o la cantidad y el precio', 400);
  const a = await prisma.asset.create({
    data: { ...clean(data), value, currency: data.currency ?? user.baseCurrency, userId },
  });
  await snapshot(prisma, a, data.date);
  return get(prisma, userId, a.id);
}

async function update(prisma, userId, id, data) {
  const current = await getOwned(prisma, userId, id);
  const value = computeValue(data, current);
  const patch = clean(data);
  if (value !== undefined) patch.value = value;
  const a = await prisma.asset.update({ where: { id }, data: patch });
  const changed = ['value', 'quantity', 'unitPrice'].some((k) => data[k] !== undefined);
  if (changed) await snapshot(prisma, a, data.date);
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.asset.delete({ where: { id } });
}

async function removeValuation(prisma, userId, id, date) {
  await getOwned(prisma, userId, id);
  const count = await prisma.assetValuation.count({ where: { assetId: id } });
  if (count <= 1) throw new AppError('Tiene que quedar al menos un valor', 400);
  await prisma.assetValuation.deleteMany({ where: { assetId: id, date: toDate(date) } });
  // El valor actual pasa a ser el de la última valuación que queda.
  const last = await prisma.assetValuation.findFirst({ where: { assetId: id }, orderBy: { date: 'desc' } });
  await prisma.asset.update({ where: { id }, data: { value: last.value, quantity: last.quantity, unitPrice: last.unitPrice } });
  return get(prisma, userId, id);
}

// Total del patrimonio, por tipo, y su evolución mensual (último valor
// conocido de cada bien al cierre de cada mes). Se puede ver en pesos o en
// dólares (`display`): entre ARS y USD se usa el dólar MEP de una API pública
// (el del día para los valores actuales, el de cada fecha para la evolución).
// Si la API no responde se usa la cotización del dólar cargada por el usuario.
async function overview(prisma, user, months = 12, display = null) {
  const base = user.baseCurrency;
  const target = ['ARS', 'USD'].includes(display) ? display : base;
  const { convert, rateFor, missing } = await rateService.converter(prisma, user.id, base);
  const mep = await mepService.rates();
  const todayStr = today();

  // Pesos por dólar a una fecha: MEP, y si no hay, lo que cargó el usuario.
  let mepSource = null;
  function arsPerUsd(date) {
    const m = mep.rateAt(date, date === todayStr);
    if (m) {
      mepSource = mepSource ?? 'api';
      return m;
    }
    const manual = base === 'ARS' ? rateFor('USD', date) : base === 'USD' ? (rateFor('ARS', date) ? 1 / rateFor('ARS', date) : null) : null;
    if (manual) mepSource = 'manual';
    return manual;
  }

  const pesoDollar = (c) => c === 'ARS' || c === 'USD';
  function toTarget(amount, currency, date = todayStr) {
    if (!amount) return 0;
    if (currency === target) return amount;
    if (!pesoDollar(target) || !pesoDollar(base)) {
      return convert(amount, currency, date);
    }
    // Primero a pesos, después a la moneda elegida.
    let ars;
    if (currency === 'ARS') ars = amount;
    else {
      const usd = currency === 'USD' ? amount : null;
      if (usd === null && base === 'ARS') ars = convert(amount, currency, date);
      else {
        const inUsd = usd ?? convert(amount, currency, date); // base USD
        if (!inUsd) return 0;
        const r = arsPerUsd(date);
        if (!r) { missing.add('USD'); return 0; }
        ars = inUsd * r;
      }
    }
    if (target === 'ARS') return round2(ars);
    const r = arsPerUsd(date);
    if (!r) { missing.add('USD'); return 0; }
    return round2(ars / r);
  }

  const assets = await prisma.asset.findMany({
    where: { userId: user.id, archived: false },
    include: { valuations: { orderBy: { date: 'asc' } } },
  });
  const byType = {};
  const values = {};
  let total = 0;
  let invested = 0;
  let investedValue = 0;
  for (const a of assets) {
    const v = toTarget(toNumber(a.value), a.currency);
    values[a.id] = v;
    total += v;
    byType[a.type] = (byType[a.type] ?? 0) + v;
    if (a.invested !== null) {
      invested += toTarget(toNumber(a.invested), a.currency);
      investedValue += v;
    }
  }
  const end = monthOf(todayStr);
  const history = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(end, -i);
    const cutoff = i === 0 ? todayStr : lastDayOfMonth(m);
    let sum = 0;
    for (const a of assets) {
      let last = null;
      for (const v of a.valuations) {
        if (fromDate(v.date) > cutoff) break;
        last = v;
      }
      if (last) sum += toTarget(toNumber(last.value), a.currency, cutoff);
    }
    history.push({ month: m, total: round2(sum) });
  }
  const mepToday = pesoDollar(base) ? arsPerUsd(todayStr) : null;
  return {
    baseCurrency: base,
    currency: target,
    total: round2(total),
    invested: round2(invested),
    gain: round2(investedValue - invested),
    byType: Object.entries(byType).map(([type, t]) => ({ type, total: round2(t) })).sort((a, b) => b.total - a.total),
    history,
    values,
    mep: mepToday
      ? { rate: mepToday, source: mep.current ? 'api' : mepSource, updatedAt: mep.current?.updatedAt ?? null }
      : null,
    missingRates: [...missing],
  };
}

// Total actual en moneda principal (para el patrimonio neto del resumen).
async function totalIn(prisma, userId, convert) {
  const rows = await prisma.asset.findMany({ where: { userId, archived: false }, select: { value: true, currency: true } });
  return rows.reduce((s, a) => s + convert(toNumber(a.value), a.currency), 0);
}

module.exports = { TYPES, list, get, create, update, remove, removeValuation, overview, totalIn };
