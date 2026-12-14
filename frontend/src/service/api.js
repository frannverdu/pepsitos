import { useAuthStore } from './authStore';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

// Dos pantallas o componentes que piden lo mismo a la vez comparten la misma
// llamada (cada uno recibe su copia).
const inflight = new Map();
function request(endpoint, options = {}) {
    if (options.method && options.method !== 'GET') return send(endpoint, options);
    const key = `${useAuthStore().token.value ?? ''}|${endpoint}`;
    let p = inflight.get(key);
    if (!p) {
        p = send(endpoint, options).finally(() => inflight.delete(key));
        inflight.set(key, p);
    }
    return p.then((d) => (d && typeof d === 'object' ? structuredClone(d) : d));
}

async function send(endpoint, options = {}) {
    const { token } = useAuthStore();
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token.value) headers.Authorization = `Bearer ${token.value}`;

    let response;
    try {
        response = await fetch(`${BASE_URL}${endpoint}`, {
            ...options,
            headers,
            body: options.body === undefined ? undefined : JSON.stringify(options.body)
        });
    } catch {
        // Sin internet o el servidor no responde: el navegador da un "Failed to fetch" en inglés.
        throw Object.assign(new Error('No hay conexión con el servidor. Revisá tu internet y probá de nuevo.'), { status: 0, api: true });
    }

    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        if (response.status === 401 && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/register')) {
            // La sesión venció o se cerró (por ejemplo, cambiaron la contraseña en otro dispositivo).
            import('./session').then((m) => m.signOut({ server: false }));
        }
        const fallback = response.status >= 500 ? 'Algo falló en el servidor. Probá de nuevo en un rato.' : `Error ${response.status}`;
        throw Object.assign(new Error(data.error || fallback), { status: response.status, api: true });
    }
    return data;
}

const qs = (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    return q.toString() ? `?${q}` : '';
};

export const apiService = {
    // Auth
    login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
    register: (data) => request('/auth/register', { method: 'POST', body: data }),
    getAuthConfig: () => request('/auth/config'),
    getMe: () => request('/auth/me'),
    getProgress: () => request('/auth/me/progress'),
    updateMe: (data) => request('/auth/me', { method: 'PATCH', body: data }),
    changePassword: (current, password) => request('/auth/me/password', { method: 'POST', body: { current, password } }),
    deleteMe: (password) => request('/auth/me/delete', { method: 'POST', body: { password } }),

    // Resumen del mes
    getSummary: (month) => request(`/summary${qs({ month })}`),

    // Cuentas
    getAccounts: () => request('/accounts'),
    getAccountTrend: () => request('/accounts/trend'),
    createAccount: (data) => request('/accounts', { method: 'POST', body: data }),
    updateAccount: (id, data) => request(`/accounts/${id}`, { method: 'PATCH', body: data }),
    deleteAccount: (id) => request(`/accounts/${id}`, { method: 'DELETE' }),

    // Tarjetas y resúmenes
    getCards: () => request('/cards'),
    getUpcoming: () => request('/cards/upcoming'),
    getCard: (id) => request(`/cards/${id}`),
    createCard: (data) => request('/cards', { method: 'POST', body: data }),
    updateCard: (id, data) => request(`/cards/${id}`, { method: 'PATCH', body: data }),
    deleteCard: (id) => request(`/cards/${id}`, { method: 'DELETE' }),
    getStatements: (id) => request(`/cards/${id}/statements`),
    getStatement: (id, month) => request(`/cards/${id}/statements/${month}`),
    setStatementDates: (id, month, data) => request(`/cards/${id}/statements/${month}`, { method: 'PUT', body: data }),

    // Categorías
    getCategories: () => request('/categories'),
    createCategory: (data) => request('/categories', { method: 'POST', body: data }),
    updateCategory: (id, data) => request(`/categories/${id}`, { method: 'PATCH', body: data }),
    deleteCategory: (id) => request(`/categories/${id}`, { method: 'DELETE' }),

    // Movimientos. scope "group" = todas las cuotas de la compra.
    getTransactions: (filters) => request(`/transactions${qs(filters)}`),
    createTransaction: (data) => request('/transactions', { method: 'POST', body: data }),
    updateTransaction: (id, data, scope) => request(`/transactions/${id}${qs({ scope })}`, { method: 'PATCH', body: data }),
    deleteTransaction: (id, scope) => request(`/transactions/${id}${qs({ scope })}`, { method: 'DELETE' }),
    // Descripciones anteriores parecidas, con su categoría, cuenta y monto.
    getSuggestions: (q, kind) => request(`/transactions/suggestions${qs({ q, kind })}`),
    guessCategory: (q, kind) => request(`/transactions/guess${qs({ q, kind })}`),
    // Categorías más usadas y último medio de pago, para la carga rápida.
    getQuick: (kind) => request(`/transactions/quick${qs({ kind })}`),

    // Presupuestos
    getBudgets: (month) => request(`/budgets${qs({ month })}`),
    getBudgetSuggestions: () => request('/budgets/suggestions'),
    createBudget: (data) => request('/budgets', { method: 'POST', body: data }),
    createBudgets: (items) => request('/budgets/bulk', { method: 'POST', body: { items } }),
    updateBudget: (id, data) => request(`/budgets/${id}`, { method: 'PATCH', body: data }),
    deleteBudget: (id) => request(`/budgets/${id}`, { method: 'DELETE' }),

    // Gastos e ingresos fijos
    getRecurring: () => request('/recurring'),
    createRecurring: (data) => request('/recurring', { method: 'POST', body: data }),
    updateRecurring: (id, data) => request(`/recurring/${id}`, { method: 'PATCH', body: data }),
    deleteRecurring: (id) => request(`/recurring/${id}`, { method: 'DELETE' }),
    registerRecurring: (id, data = {}) => request(`/recurring/${id}/register`, { method: 'POST', body: data }),
    skipRecurring: (id) => request(`/recurring/${id}/skip`, { method: 'POST', body: {} }),

    // Metas de ahorro
    getGoals: () => request('/goals'),
    createGoal: (data) => request('/goals', { method: 'POST', body: data }),
    updateGoal: (id, data) => request(`/goals/${id}`, { method: 'PATCH', body: data }),
    deleteGoal: (id) => request(`/goals/${id}`, { method: 'DELETE' }),
    addContribution: (id, data) => request(`/goals/${id}/contributions`, { method: 'POST', body: data }),
    deleteContribution: (id, cid) => request(`/goals/${id}/contributions/${cid}`, { method: 'DELETE' }),
    getLoans: () => request('/loans'),
    createLoan: (data) => request('/loans', { method: 'POST', body: data }),
    updateLoan: (id, data) => request(`/loans/${id}`, { method: 'PATCH', body: data }),
    deleteLoan: (id) => request(`/loans/${id}`, { method: 'DELETE' }),
    addLoanEntry: (id, data) => request(`/loans/${id}/entries`, { method: 'POST', body: data }),
    deleteLoanEntry: (id, eid) => request(`/loans/${id}/entries/${eid}`, { method: 'DELETE' }),

    // Patrimonio (beta)
    getAssets: () => request('/assets'),
    getMep: () => request('/rates/mep'),
    getAssetsOverview: (currency) => request(`/assets/overview${currency ? `?currency=${currency}` : ''}`),
    getAsset: (id) => request(`/assets/${id}`),
    createAsset: (data) => request('/assets', { method: 'POST', body: data }),
    updateAsset: (id, data) => request(`/assets/${id}`, { method: 'PATCH', body: data }),
    deleteAsset: (id) => request(`/assets/${id}`, { method: 'DELETE' }),
    deleteValuation: (id, date) => request(`/assets/${id}/valuations/${date}`, { method: 'DELETE' }),

    // Reportes
    getEvolution: (params) => request(`/reports/evolution${qs(params)}`),
    getMonthly: (month) => request(`/reports/monthly${qs({ month })}`),
    getPriceChanges: () => request('/reports/prices'),

    // Recordatorios y notificaciones
    getReminders: () => request('/reminders'),
    dismissReminder: (key) => request('/reminders/dismiss', { method: 'POST', body: { key } }),
    getPushStatus: () => request('/reminders/push'),
    pushSubscribe: (sub) => request('/reminders/push/subscribe', { method: 'POST', body: sub }),
    pushUnsubscribe: (endpoint) => request('/reminders/push/unsubscribe', { method: 'POST', body: { endpoint } }),
    pushTest: () => request('/reminders/push/test', { method: 'POST', body: {} }),

    // Importar resumen de tarjeta
    importPreview: (data) => request('/import/preview', { method: 'POST', body: data }),
    importCommit: (data) => request('/import/commit', { method: 'POST', body: data }),

    // Usuarios (solo administradores)
    getUsers: () => request('/users'),
    createUser: (data) => request('/users', { method: 'POST', body: data }),
    updateUser: (id, data) => request(`/users/${id}`, { method: 'PATCH', body: data }),
    deleteUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),

    // Cotizaciones
    getRates: () => request('/rates'),

    // Descarga del CSV con el token.
    async downloadCsv() {
        const { token } = useAuthStore();
        const res = await fetch(`${BASE_URL}/transactions/export.csv`, { headers: { Authorization: `Bearer ${token.value}` } }).catch(() => {
            throw new Error('No hay conexión con el servidor. Revisá tu internet y probá de nuevo.');
        });
        if (!res.ok) throw new Error(`No se pudo descargar (error ${res.status})`);
        const match = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
        const url = URL.createObjectURL(await res.blob());
        const a = Object.assign(document.createElement('a'), { href: url, download: match ? match[1] : 'pepsitos.csv' });
        a.click();
        // Safari y Firefox empiezan la descarga después del click: se libera un rato más tarde.
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
};
