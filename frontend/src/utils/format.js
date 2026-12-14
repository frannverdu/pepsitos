const moneyFormats = new Map();

// 1234.5, 'ARS' -> "$ 1.234,50"
export function money(amount, currency = 'ARS') {
    if (!moneyFormats.has(currency)) {
        let f;
        try {
            f = new Intl.NumberFormat('es-AR', { style: 'currency', currency, minimumFractionDigits: 2 });
        } catch {
            f = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        moneyFormats.set(currency, f);
    }
    return moneyFormats.get(currency).format(amount ?? 0);
}

// Versión corta para lugares chicos: 1914000, 'ARS' -> "$ 1,9 M"
export function shortMoney(amount, currency = 'ARS') {
    try {
        return new Intl.NumberFormat('es-AR', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(amount ?? 0);
    } catch {
        return money(amount, currency);
    }
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function monthName(ym) {
    const [y, m] = ym.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
}

// Para títulos y opciones de una lista: "Diciembre 2026".
export const monthTitle = (ym) => {
    const s = monthName(ym);
    return s.charAt(0).toUpperCase() + s.slice(1);
};

export function shortDate(d) {
    if (!d) return '';
    const [y, m, day] = d.split('-');
    return `${day}/${m}/${y.slice(2)}`;
}

const pad = (n) => String(n).padStart(2, '0');

// Date (del DatePicker) <-> 'YYYY-MM-DD' (de la API), siempre en hora local.
export function toDateStr(d) {
    return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null;
}

export function fromDateStr(s) {
    if (!s) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
}

export function todayStr() {
    return toDateStr(new Date());
}

export function currentMonth() {
    return todayStr().slice(0, 7);
}

export function addMonths(ym, n) {
    const [y, m] = ym.split('-').map(Number);
    const idx = y * 12 + (m - 1) + n;
    return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

export const CURRENCIES = ['ARS', 'USD', 'EUR', 'BRL', 'UYU', 'CLP'];

export const ACCOUNT_TYPES = [
    { value: 'bank', label: 'Banco', icon: 'pi pi-building-columns' },
    { value: 'cash', label: 'Efectivo', icon: 'pi pi-money-bill' },
    { value: 'wallet', label: 'Billetera virtual', icon: 'pi pi-wallet' },
    { value: 'investment', label: 'Inversión', icon: 'pi pi-chart-line' }
];

export const accountType = (v) => ACCOUNT_TYPES.find((t) => t.value === v) ?? ACCOUNT_TYPES[0];

// Estado de un resumen de tarjeta -> texto y color del Tag de PrimeVue.
export const STATEMENT_STATUS = {
    future: { label: 'Próximo', severity: 'secondary' },
    open: { label: 'Abierto', severity: 'info' },
    closed: { label: 'A pagar', severity: 'warn' },
    overdue: { label: 'Vencido', severity: 'danger' },
    paid: { label: 'Pagado', severity: 'success' }
};

export const KIND_LABELS = {
    expense: 'Gasto',
    income: 'Ingreso',
    transfer: 'Transferencia',
    card_payment: 'Pago de tarjeta'
};

export const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#eab308', '#64748b'];

// Frecuencias de los gastos fijos.
export const FREQUENCIES = [
    { value: 'monthly', label: 'Mensual', every: (n) => (n === 1 ? 'Todos los meses' : `Cada ${n} meses`) },
    { value: 'yearly', label: 'Anual', every: (n) => (n === 1 ? 'Todos los años' : `Cada ${n} años`) },
    { value: 'weekly', label: 'Semanal', every: (n) => (n === 1 ? 'Todas las semanas' : `Cada ${n} semanas`) }
];

export const frequencyText = (f, n = 1) => (FREQUENCIES.find((x) => x.value === f) ?? FREQUENCIES[0]).every(n);

// Tipos de bienes del patrimonio.
export const ASSET_TYPES = [
    { value: 'fci', label: 'Fondo común (FCI)', icon: 'pi pi-chart-line', color: '#3b82f6' },
    { value: 'crypto', label: 'Cripto', icon: 'pi pi-bitcoin', color: '#f59e0b' },
    { value: 'stock', label: 'Acciones / CEDEAR', icon: 'pi pi-chart-bar', color: '#8b5cf6' },
    { value: 'bond', label: 'Bonos / ON', icon: 'pi pi-file', color: '#06b6d4' },
    { value: 'fixed_term', label: 'Plazo fijo', icon: 'pi pi-lock', color: '#10b981' },
    { value: 'real_estate', label: 'Inmueble', icon: 'pi pi-home', color: '#ec4899' },
    { value: 'vehicle', label: 'Vehículo', icon: 'pi pi-car', color: '#f97316' },
    { value: 'other', label: 'Otro', icon: 'pi pi-box', color: '#64748b' }
];

export const assetType = (v) => ASSET_TYPES.find((t) => t.value === v) ?? ASSET_TYPES[ASSET_TYPES.length - 1];

// "Comida › Supermercado" o solo "Comida".
export const categoryLabel = (name, parentName) => (name ? (parentName ? `${parentName} › ${name}` : name) : 'Sin categoría');

// Categorías de un tipo agrupadas para un Select con optionGroup: cada grupo es
// la categoría de arriba y adentro va ella misma ("General") y sus subcategorías.
export function groupedCategories(categories, kind) {
    // Sin `kind` van todas (primero gastos, después ingresos).
    const tops = categories.filter((c) => (!kind || c.kind === kind) && !c.parentId && !c.archived);
    return tops.map((t) => ({
        label: kind ? t.name : `${t.name}${t.kind === 'income' ? ' (ingreso)' : ''}`,
        color: t.color,
        emoji: t.emoji,
        items: [
            { id: t.id, name: t.name, label: t.name, fullLabel: t.name, color: t.color, emoji: t.emoji, top: true },
            ...categories
                .filter((c) => c.parentId === t.id && !c.archived)
                .map((c) => ({ id: c.id, name: c.name, label: c.name, fullLabel: `${t.name} › ${c.name}`, color: c.color ?? t.color, emoji: c.emoji || t.emoji }))
        ]
    }));
}

// Cantidad de días entre hoy y una fecha 'YYYY-MM-DD' (negativo si ya pasó).
export function daysFromToday(date) {
    const a = fromDateStr(todayStr());
    const b = fromDateStr(date);
    return Math.round((b - a) / 86400000);
}
