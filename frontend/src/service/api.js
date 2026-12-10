import { useAuthStore } from './authStore';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

async function request(endpoint, options = {}) {
    const { token } = useAuthStore();
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token.value) headers.Authorization = `Bearer ${token.value}`;

    const response = await fetch(`${BASE_URL}${endpoint}`, {
        ...options,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });

    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        if (response.status === 401 && !endpoint.includes('/auth/login')) {
            useAuthStore().logout();
            window.location.href = '/auth/login';
        }
        throw new Error(data.error || `Error ${response.status}`);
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
    getMe: () => request('/auth/me'),
    updateMe: (data) => request('/auth/me', { method: 'PATCH', body: data }),

    // Resumen del mes
    getSummary: (month) => request(`/summary${qs({ month })}`),

    // Cuentas
    getAccounts: () => request('/accounts'),
    createAccount: (data) => request('/accounts', { method: 'POST', body: data }),
    updateAccount: (id, data) => request(`/accounts/${id}`, { method: 'PATCH', body: data }),
    deleteAccount: (id) => request(`/accounts/${id}`, { method: 'DELETE' }),

    // Tarjetas y resúmenes
    getCards: () => request('/cards'),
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

    // Cotizaciones
    getRates: () => request('/rates'),
    saveRate: (data) => request('/rates', { method: 'POST', body: data }),
    deleteRate: (id) => request(`/rates/${id}`, { method: 'DELETE' }),

    // Descarga del CSV con el token.
    async downloadCsv() {
        const { token } = useAuthStore();
        const res = await fetch(`${BASE_URL}/transactions/export.csv`, { headers: { Authorization: `Bearer ${token.value}` } });
        if (!res.ok) throw new Error(`Error ${res.status}`);
        const match = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
        const url = URL.createObjectURL(await res.blob());
        const a = Object.assign(document.createElement('a'), { href: url, download: match ? match[1] : 'finanzas.csv' });
        a.click();
        URL.revokeObjectURL(url);
    }
};
