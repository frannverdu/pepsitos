const AppError = require('../utils/AppError');
const { toNumber } = require('../utils/money');
const { addMonths, addMonthsToDate, fromDate, lastDayOfMonth, monthOf, toDate, today } = require('../utils/dates');
const rateService = require('./rateService');
const recurringService = require('./recurringService');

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
    insurance: insuranceOf(a, value),
    updatedAt: a.updatedAt,
    valuations: a.valuations?.map((v) => ({
      date: fromDate(v.date),
      value: toNumber(v.value),
      quantity: toNumber(v.quantity),
      unitPrice: toNumber(v.unitPrice),
    })),
  };
}

const INSURABLE = ['vehicle', 'real_estate'];

// Datos del seguro, o null si no tiene. `gapPct`: cuánto menos que el valor del
// bien es la suma asegurada (si están en la misma moneda).
function insuranceOf(a, value) {
  const has = a.insuranceCompany || a.insuranceAmount != null || a.insuranceExpiry || a.insuredValue != null;
  if (!has) return null;
  const insuredValue = toNumber(a.insuredValue);
  const currency = a.insuranceCurrency ?? a.currency;
  return {
    company: a.insuranceCompany,
    coverage: a.insuranceCoverage,
    policy: a.insurancePolicy,
    amount: toNumber(a.insuranceAmount),
    currency,
    insuredValue,
    expiry: a.insuranceExpiry ? fromDate(a.insuranceExpiry) : null,
    recurringId: a.insuranceRecurringId,
    gapPct: insuredValue != null && value > 0 && currency === a.currency ? round2(((value - insuredValue) / value) * 100) : null,
  };
}

// Categoría para la cuota: "Seguro del auto" (o del hogar). Si no existe se crea
// dentro de Transporte (u Hogar); si tampoco está, va sin categoría.
async function insuranceCategory(prisma, userId, type) {
  const [name, parentName] = type === 'real_estate' ? ['Seguro del hogar', 'Hogar'] : ['Seguro del auto', 'Transporte'];
  const found = await prisma.category.findFirst({
    where: { userId, kind: 'expense', archived: false, name: { in: [name, 'Seguros', 'Seguro'] } },
    orderBy: { name: 'desc' },
  });
  if (found) return found.id;
  const parent = await prisma.category.findFirst({ where: { userId, kind: 'expense', parentId: null, name: parentName } });
  if (!parent) return null;
  const c = await prisma.category.create({ data: { userId, kind: 'expense', name, emoji: '🛡️', parentId: parent.id } });
  return c.id;
}

// Antes de guardar nada: que el gasto fijo pedido se pueda crear.
async function checkInsuranceRecurring(prisma, userId, merged, wanted) {
  if (!wanted) return;
  if (!merged.insuranceAmount) throw new AppError('Cargá la cuota del seguro para crear el gasto fijo', 400);
  if (Boolean(wanted.accountId) === Boolean(wanted.cardId)) throw new AppError('Elegí con qué cuenta o tarjeta se paga el seguro', 400);
  const cur = merged.insuranceCurrency ?? merged.currency;
  if (wanted.accountId) {
    const acc = await prisma.account.findFirst({ where: { id: wanted.accountId, userId } });
    if (!acc) throw new AppError('Cuenta no encontrada', 404);
    if (acc.currency !== cur) throw new AppError(`La cuenta es en ${acc.currency} y la cuota en ${cur}`, 400);
  } else if (!(await prisma.card.findFirst({ where: { id: wanted.cardId, userId } }))) {
    throw new AppError('Tarjeta no encontrada', 404);
  }
}

// Crea, actualiza o saca el gasto fijo mensual de la cuota del seguro.
async function syncInsuranceRecurring(prisma, userId, asset, wanted) {
  const linked = asset.insuranceRecurringId
    ? await prisma.recurring.findFirst({ where: { id: asset.insuranceRecurringId, userId } })
    : null;
  const amount = toNumber(asset.insuranceAmount);
  if (wanted === null || (wanted === undefined && linked && !amount)) {
    if (linked) await prisma.recurring.delete({ where: { id: linked.id } });
    if (asset.insuranceRecurringId) await prisma.asset.update({ where: { id: asset.id }, data: { insuranceRecurringId: null } });
    return;
  }
  if (wanted === undefined) {
    // Lo borraron desde Gastos fijos: se olvida el vínculo.
    if (!linked && asset.insuranceRecurringId) await prisma.asset.update({ where: { id: asset.id }, data: { insuranceRecurringId: null } });
    // Cambió la cuota: el gasto fijo la sigue.
    if (linked && amount && toNumber(linked.amount) !== amount) await recurringService.update(prisma, userId, linked.id, { amount });
    return;
  }
  const source = { accountId: wanted.accountId || null, cardId: wanted.cardId || null };
  const data = {
    ...source,
    amount,
    currency: asset.insuranceCurrency ?? asset.currency,
    description: `Seguro ${asset.name}`,
    ...(wanted.nextDate ? { nextDate: wanted.nextDate } : {}),
  };
  if (linked) {
    await recurringService.update(prisma, userId, linked.id, data);
    return;
  }
  const r = await recurringService.create(prisma, userId, {
    ...data,
    kind: 'expense',
    // Sin fecha, el primer pago es dentro de un mes (no se carga uno hoy).
    nextDate: wanted.nextDate ?? addMonthsToDate(today(), 1),
    frequency: 'monthly',
    interval: 1,
    autoCreate: true,
    categoryId: await insuranceCategory(prisma, userId, asset.type),
    note: [asset.insuranceCompany, asset.insurancePolicy && `Póliza ${asset.insurancePolicy}`].filter(Boolean).join(' · ') || undefined,
  });
  await prisma.asset.update({ where: { id: asset.id }, data: { insuranceRecurringId: r.id } });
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
  const out = serialize(await prisma.asset.findUnique({
    where: { id },
    include: { valuations: { orderBy: { date: 'desc' }, take: 120 } },
  }));
  if (out.insurance?.recurringId) {
    const r = await prisma.recurring.findFirst({ where: { id: out.insurance.recurringId, userId } });
    out.insurance.recurring = r
      ? { id: r.id, accountId: r.accountId, cardId: r.cardId, nextDate: fromDate(r.nextDate), amount: toNumber(r.amount), currency: r.currency, active: r.active }
      : null;
  }
  return out;
}

function clean(d) {
  const out = { ...d };
  for (const k of ['ticker', 'note', 'insuranceCompany', 'insuranceCoverage', 'insurancePolicy']) if (out[k] === '') out[k] = null;
  if (out.insuranceExpiry !== undefined) out.insuranceExpiry = out.insuranceExpiry ? toDate(out.insuranceExpiry) : null;
  delete out.date;
  delete out.insuranceRecurring;
  return out;
}

const INSURANCE_KEYS = ['insuranceCompany', 'insuranceCoverage', 'insurancePolicy', 'insuranceAmount', 'insuranceCurrency', 'insuredValue', 'insuranceExpiry', 'insuranceRecurring'];
function checkInsurable(type, data) {
  if (!INSURABLE.includes(type) && INSURANCE_KEYS.some((k) => data[k] != null && data[k] !== '')) {
    throw new AppError('El seguro es para vehículos e inmuebles', 400);
  }
}

async function create(prisma, userId, data) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const value = computeValue(data);
  if (value === undefined || value === null) throw new AppError('Cargá el valor, o la cantidad y el precio', 400);
  checkInsurable(data.type, data);
  await checkInsuranceRecurring(prisma, userId, { ...data, currency: data.currency ?? user.baseCurrency }, data.insuranceRecurring);
  const a = await prisma.asset.create({
    data: { ...clean(data), value, currency: data.currency ?? user.baseCurrency, userId },
  });
  await snapshot(prisma, a, data.date);
  if (data.insuranceRecurring) await syncInsuranceRecurring(prisma, userId, a, data.insuranceRecurring);
  return get(prisma, userId, a.id);
}

async function update(prisma, userId, id, data) {
  const current = await getOwned(prisma, userId, id);
  checkInsurable(data.type ?? current.type, data);
  const merged = { ...current, ...data, insuranceAmount: data.insuranceAmount !== undefined ? data.insuranceAmount : toNumber(current.insuranceAmount) };
  await checkInsuranceRecurring(prisma, userId, merged, data.insuranceRecurring);
  const value = computeValue(data, current);
  const patch = clean(data);
  if (value !== undefined) patch.value = value;
  const a = await prisma.asset.update({ where: { id }, data: patch });
  const changed = ['value', 'quantity', 'unitPrice'].some((k) => data[k] !== undefined);
  if (changed) await snapshot(prisma, a, data.date);
  await syncInsuranceRecurring(prisma, userId, a, data.insuranceRecurring);
  return get(prisma, userId, id);
}

async function remove(prisma, userId, id) {
  const a = await getOwned(prisma, userId, id);
  // Sin el bien, la cuota del seguro deja de cargarse sola (los gastos ya cargados quedan).
  if (a.insuranceRecurringId) await prisma.recurring.deleteMany({ where: { id: a.insuranceRecurringId, userId } });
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

// Total del patrimonio en moneda principal, por tipo, y su evolución mensual
// (último valor conocido de cada bien al cierre de cada mes).
async function overview(prisma, user, months = 12) {
  const base = user.baseCurrency;
  const { convert, missing } = await rateService.converter(prisma, user.id, base);
  const assets = await prisma.asset.findMany({
    where: { userId: user.id, archived: false },
    include: { valuations: { orderBy: { date: 'asc' } } },
  });
  const byType = {};
  let total = 0;
  let invested = 0;
  let investedValue = 0;
  for (const a of assets) {
    const v = convert(toNumber(a.value), a.currency);
    total += v;
    byType[a.type] = (byType[a.type] ?? 0) + v;
    if (a.invested !== null) {
      invested += convert(toNumber(a.invested), a.currency);
      investedValue += v;
    }
  }
  const end = monthOf(today());
  const history = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(end, -i);
    const cutoff = i === 0 ? today() : lastDayOfMonth(m);
    let sum = 0;
    for (const a of assets) {
      let last = null;
      for (const v of a.valuations) {
        if (fromDate(v.date) > cutoff) break;
        last = v;
      }
      if (last) sum += convert(toNumber(last.value), a.currency, cutoff);
    }
    history.push({ month: m, total: round2(sum) });
  }
  return {
    baseCurrency: base,
    total: round2(total),
    invested: round2(invested),
    gain: round2(investedValue - invested),
    byType: Object.entries(byType).map(([type, t]) => ({ type, total: round2(t) })).sort((a, b) => b.total - a.total),
    history,
    missingRates: [...missing],
  };
}

// Total actual en moneda principal (para el patrimonio neto del resumen).
async function totalIn(prisma, userId, convert) {
  const rows = await prisma.asset.findMany({ where: { userId, archived: false }, select: { value: true, currency: true } });
  return rows.reduce((s, a) => s + convert(toNumber(a.value), a.currency), 0);
}

module.exports = { TYPES, INSURABLE, list, get, create, update, remove, removeValuation, overview, totalIn };
