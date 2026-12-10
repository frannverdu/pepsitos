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
