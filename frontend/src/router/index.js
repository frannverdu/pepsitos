import AppLayout from '@/layout/AppLayout.vue';
import { useAuthStore } from '@/service/authStore';
import { createRouter, createWebHistory } from 'vue-router';

const router = createRouter({
    history: createWebHistory(),
    routes: [
        {
            path: '/',
            component: AppLayout,
            meta: { requiresAuth: true },
            children: [
                { path: '', name: 'dashboard', meta: { title: 'Resumen' }, component: () => import('@/views/dashboard/DashboardView.vue') },
                { path: '/movimientos', name: 'transactions', meta: { title: 'Movimientos' }, component: () => import('@/views/transactions/TransactionList.vue') },
                { path: '/tarjetas', name: 'cards', meta: { title: 'Tarjetas' }, component: () => import('@/views/cards/CardList.vue') },
                { path: '/tarjetas/:id', name: 'card', meta: { title: 'Tarjeta' }, component: () => import('@/views/cards/CardDetail.vue') },
                { path: '/tarjetas/:id/:month', name: 'statement', meta: { title: 'Resumen de tarjeta' }, component: () => import('@/views/cards/StatementDetail.vue') },
                { path: '/cuentas', name: 'accounts', meta: { title: 'Cuentas' }, component: () => import('@/views/accounts/AccountList.vue') },
                { path: '/presupuestos', name: 'budgets', meta: { title: 'Presupuestos' }, component: () => import('@/views/budgets/BudgetList.vue') },
                { path: '/recurrentes', name: 'recurring', meta: { title: 'Gastos fijos' }, component: () => import('@/views/recurring/RecurringList.vue') },
                { path: '/metas', name: 'goals', meta: { title: 'Metas de ahorro' }, component: () => import('@/views/goals/GoalList.vue') },
                { path: '/prestamos', name: 'loans', meta: { title: 'Préstamos' }, component: () => import('@/views/loans/LoanList.vue') },
                { path: '/patrimonio', name: 'assets', meta: { title: 'Patrimonio' }, component: () => import('@/views/assets/AssetList.vue') },
                { path: '/mi-mes', name: 'monthly', meta: { title: 'Tu mes' }, component: () => import('@/views/monthly/MonthlyView.vue') },
                { path: '/reportes', name: 'reports', meta: { title: 'Reportes' }, component: () => import('@/views/reports/ReportsView.vue') },
                { path: '/importar', name: 'import', meta: { title: 'Importar resumen' }, component: () => import('@/views/import/ImportView.vue') },
                { path: '/ajustes', name: 'settings', meta: { title: 'Ajustes' }, component: () => import('@/views/settings/SettingsView.vue') }
            ]
        },
        // Carga rápida (la abre el acceso directo del celular): pantalla completa, sin menú.
        { path: '/rapido', name: 'quick', meta: { requiresAuth: true }, component: () => import('@/views/quick/QuickAddView.vue') },
        { path: '/auth/login', name: 'login', component: () => import('@/views/auth/LoginView.vue') },
        { path: '/auth/registro', name: 'register', component: () => import('@/views/auth/RegisterView.vue') },
        { path: '/:pathMatch(.*)*', redirect: '/' }
    ]
});

router.beforeEach((to) => {
    const { isAuthenticated } = useAuthStore();
    // Después de entrar se vuelve a donde se quería ir (por ejemplo, la carga rápida).
    if (to.matched.some((r) => r.meta.requiresAuth) && !isAuthenticated.value) return { name: 'login', query: to.fullPath !== '/' ? { volver: to.fullPath } : {} };
    if (['login', 'register'].includes(to.name) && isAuthenticated.value) return { name: 'dashboard' };
});

export default router;
