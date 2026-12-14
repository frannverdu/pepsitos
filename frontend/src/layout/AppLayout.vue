<script setup>
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { useReminders } from '@/service/reminders';
import { signOut } from '@/service/session';
import { money, shortDate } from '@/utils/format';
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

// El formulario de movimientos y el buscador se cargan cuando se abren por
// primera vez (y se bajan antes, en un momento libre): la app abre más rápido.
const loadTxDialog = () => import('@/components/TransactionFormDialog.vue');
const loadSearch = () => import('@/components/GlobalSearch.vue');
const TransactionFormDialog = defineAsyncComponent(loadTxDialog);
const GlobalSearch = defineAsyncComponent(loadSearch);
const used = reactive({ add: false, edit: false, search: false });
import { useRoute, useRouter } from 'vue-router';
import { useDarkMode } from './useDarkMode';
import { usePullToRefresh } from './usePullToRefresh';
import { useEdgeBack } from './useEdgeBack';
import { pageTitle } from '@/service/pageTitle';

const route = useRoute();
const router = useRouter();
const { user, setUser } = useAuthStore();
const { catalog, reload } = useCatalog();
const { dark, toggle: toggleDark } = useDarkMode();

const drawer = ref(false);
const adding = ref(false);

const NAV = [
    {
        items: [
            { label: 'Resumen', icon: 'pi pi-chart-pie', to: '/' },
            { label: 'Movimientos', icon: 'pi pi-list', to: '/movimientos' },
            { label: 'Tarjetas', icon: 'pi pi-credit-card', to: '/tarjetas' },
            { label: 'Cuentas', icon: 'pi pi-wallet', to: '/cuentas' }
        ]
    },
    {
        title: 'Planificar',
        items: [
            { label: 'Tu mes', icon: 'pi pi-trophy', to: '/mi-mes' },
            { label: 'Presupuestos', icon: 'pi pi-chart-bar', to: '/presupuestos' },
            { label: 'Gastos fijos', icon: 'pi pi-replay', to: '/recurrentes' },
            { label: 'Metas de ahorro', icon: 'pi pi-flag', to: '/metas' },
            { label: 'Préstamos', icon: 'pi pi-users', to: '/prestamos' },
            { label: 'Patrimonio', icon: 'pi pi-building', to: '/patrimonio', beta: true },
            { label: 'Reportes', icon: 'pi pi-chart-line', to: '/reportes' },
            { label: 'Importar resumen', icon: 'pi pi-file-import', to: '/importar' }
        ]
    },
    {
        title: 'Cuenta',
        items: [{ label: 'Ajustes', icon: 'pi pi-cog', to: '/ajustes' }]
    }
];

// Barra inferior del celular: las pantallas más usadas, el botón de agregar y "Más".
const TABS = [
    { label: 'Resumen', icon: 'pi pi-chart-pie', to: '/' },
    { label: 'Movimientos', icon: 'pi pi-list', to: '/movimientos' },
    { add: true },
    { label: 'Tarjetas', icon: 'pi pi-credit-card', to: '/tarjetas' }
];

const isActive = (to) => (to === '/' ? route.path === '/' : route.path.startsWith(to));
const moreActive = computed(() => !TABS.some((t) => t.to && isActive(t.to)));

const userMenu = ref();
const userItems = [
    { label: 'Ajustes', icon: 'pi pi-cog', command: () => router.push('/ajustes') },
    { label: 'Cerrar sesión', icon: 'pi pi-sign-out', command: () => signOut() }
];

// Avisos: resúmenes por vencer, gastos fijos pendientes, presupuestos y gastos para revisar.
const { reminders: reminderState, load: loadReminders, dismiss, iconOf } = useReminders();
const reminders = computed(() => reminderState.items);
const bell = ref();
const urgent = computed(() => reminders.value.filter((r) => r.level !== 'info').length);
const LEVEL = { danger: 'text-red-500', warn: 'text-orange-500', info: 'text-muted-color' };
function openReminder(r) {
    bell.value.hide();
    router.push(r.link);
}

watch(() => route.fullPath, () => (drawer.value = false));
watch(() => catalog.version, loadReminders);
onMounted(() => {
    reload().catch(() => {});
    // Refresca los datos del usuario (por ejemplo, si lo hicieron administrador).
    apiService.getMe().then(setUser).catch(() => {});
});

// Tirar para actualizar: recarga el catálogo, los avisos y vuelve a montar la pantalla.
const refreshKey = ref(0);

// Al entrar a un detalle (p. ej. una tarjeta o un resumen) la pantalla entra desde
// la derecha; al volver, desde la izquierda. Entre secciones del mismo nivel, solo aparece.
const depth = (p) => p.split('/').filter(Boolean).length;
const pageAnim = ref('page-in');
watch(
    () => route.path,
    (to, from) => {
        const a = depth(from ?? '/');
        const b = depth(to);
        pageAnim.value = b > a && b >= 2 ? 'page-fwd' : a >= 2 && b < a ? 'page-back' : 'page-in';
    }
);
useEdgeBack(router);
const { pull, refreshing, threshold } = usePullToRefresh(async () => {
    await Promise.all([reload(), loadReminders()]);
    refreshKey.value++;
});

// Buscador: lupa del encabezado, Ctrl+K (o Cmd+K) y "/" fuera de un campo de texto.
const searching = ref(false);
const searchPages = NAV.flatMap((g) => g.items);
const addKind = ref('expense');
const editTx = ref(null);
const editing = ref(false);
watch(adding, (v) => v && (used.add = true), { immediate: true });
watch(editing, (v) => v && (used.edit = true), { immediate: true });
watch(searching, (v) => v && (used.search = true), { immediate: true });
function onSearchAdd(kind) {
    addKind.value = kind;
    add();
}
function openTx(t) {
    editTx.value = t;
    editing.value = true;
}
function onGlobalKey(e) {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        searching.value = !searching.value;
    } else if (e.key === '/' && !typing && !searching.value) {
        e.preventDefault();
        searching.value = true;
    }
}
onMounted(() => {
    window.addEventListener('keydown', onGlobalKey);
    // Bajar de antemano las otras pantallas (en un momento libre) para que pasar
    // de una a otra sea instantáneo. No con "ahorro de datos".
    if (!navigator.connection?.saveData) {
        const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
        idle(
            () => {
                loadTxDialog().catch(() => {});
                loadSearch().catch(() => {});
                // Los gráficos ya no frenan la primera carga: se bajan acá, en un momento libre.
                import('vue3-apexcharts').catch(() => {});
                for (const r of router.getRoutes()) {
                    const c = r.components?.default;
                    if (typeof c === 'function') c().catch(() => {});
                }
            },
            { timeout: 4000 }
        );
    }
    // Acceso directo "Buscar" del ícono de la app.
    if (route.query.buscar) {
        searching.value = true;
        router.replace({ query: { ...route.query, buscar: undefined } });
    }
});
onBeforeUnmount(() => window.removeEventListener('keydown', onGlobalKey));

// La barra de arriba se marca (borde y fondo más sólido) apenas se baja, para que
// lo que pasa por detrás no se mezcle con el título.
const scrolled = ref(false);
const onScroll = () => (scrolled.value = window.scrollY > 4);
onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }));
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll));

const canAdd = computed(() => catalog.accounts.length > 0 || catalog.cards.length > 0);
function add() {
    if (canAdd.value) adding.value = true;
    else router.push('/cuentas');
}
const showBack = computed(() => ['card', 'statement'].includes(route.name));
// Volver: a la pantalla anterior si se vino desde la app; si se entró directo
// (un link o un aviso), a la pantalla de arriba.
function goBack() {
    if (window.history.state?.back) return router.back();
    router.push(route.name === 'statement' ? `/tarjetas/${route.params.id}` : '/tarjetas');
}
const title = computed(() => pageTitle.value ?? route.meta.title);
watch(
    () => route.path,
    () => (pageTitle.value = null)
);
watch(title, (t) => (document.title = t ? `${t} · Pepsitos` : 'Pepsitos'), { immediate: true });
const initials = computed(() =>
    (user.value?.name ?? '?')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('')
);
</script>

<template>
    <div class="min-h-screen">
        <!-- Menú lateral en pantallas grandes -->
        <aside class="sidebar hidden lg:flex fixed inset-y-0 left-0 w-68 flex-col p-4 overflow-y-auto">
            <router-link to="/" class="flex items-center gap-3 px-2 pt-1 pb-5 no-underline text-color">
                <img src="/icon.svg" alt="" width="38" height="38" class="rounded-xl shadow-md" />
                <span class="text-xl font-extrabold tracking-tight">Pepsitos</span>
            </router-link>
            <nav class="flex flex-col gap-4 flex-1">
                <div v-for="(group, gi) in NAV" :key="gi" class="flex flex-col gap-0.5">
                    <div v-if="group.title" class="nav-title">{{ group.title }}</div>
                    <router-link v-for="n in group.items" :key="n.to" :to="n.to" class="nav-link" :class="{ 'nav-active': isActive(n.to) }">
                        <i :class="n.icon" />
                        <span class="flex-1">{{ n.label }}</span>
                        <span v-if="n.beta" class="beta">Beta</span>
                    </router-link>
                </div>
            </nav>
            <button type="button" class="user-card mt-4" @click="userMenu.toggle($event)">
                <span class="avatar">{{ initials }}</span>
                <span class="flex-1 min-w-0 text-left">
                    <span class="block font-semibold truncate">{{ user?.name }}</span>
                    <span class="block text-xs text-muted-color truncate">{{ user?.email }}</span>
                </span>
                <i class="pi pi-ellipsis-v text-muted-color" />
            </button>
        </aside>

        <Drawer v-model:visible="drawer" position="right" class="w-76!">
            <template #header>
                <span class="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                    <img src="/icon.svg" alt="" width="30" height="30" class="rounded-lg" />
                    Pepsitos
                </span>
            </template>
            <nav class="flex flex-col gap-4">
                <div v-for="(group, gi) in NAV" :key="gi" class="flex flex-col gap-0.5">
                    <div v-if="group.title" class="nav-title">{{ group.title }}</div>
                    <router-link v-for="n in group.items" :key="n.to" :to="n.to" class="nav-link py-3!" :class="{ 'nav-active': isActive(n.to) }">
                        <i :class="n.icon" />
                        <span class="flex-1">{{ n.label }}</span>
                        <span v-if="n.beta" class="beta">Beta</span>
                    </router-link>
                </div>
            </nav>
        </Drawer>

        <div class="lg:ml-68">
            <header :class="{ scrolled }" class="app-header sticky top-0 z-10 flex items-center gap-1 px-3 sm:px-5 md:px-8 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))] sm:py-3">
                <Button v-if="showBack" icon="pi pi-arrow-left" text rounded severity="secondary" aria-label="Volver" @click="goBack" />
                <img v-else src="/icon.svg" alt="" width="30" height="30" class="lg:hidden rounded-lg mr-1" />
                <h1 class="m-0 text-xl sm:text-2xl font-bold flex-1 truncate pl-1 tracking-tight">{{ title }}</h1>
                <Button icon="pi pi-search" text rounded severity="secondary" aria-label="Buscar" v-tooltip.bottom="'Buscar (Ctrl+K)'" @click="searching = true" />
                <OverlayBadge v-if="reminders.length" :value="reminders.length" :severity="urgent ? 'danger' : 'info'" size="small" class="mr-1" :class="{ 'bell-ring': urgent }">
                    <Button icon="pi pi-bell" text rounded severity="secondary" aria-label="Avisos" @click="bell.toggle($event)" />
                </OverlayBadge>
                <Button v-else icon="pi pi-bell" text rounded severity="secondary" aria-label="Avisos" @click="bell.toggle($event)" />
                <Button :icon="dark ? 'pi pi-sun' : 'pi pi-moon'" text rounded severity="secondary" aria-label="Modo oscuro" @click="toggleDark" />
                <!-- En la compu el botón de cargar va arriba: flotando tapaba montos de las listas. -->
                <Button label="Nuevo movimiento" icon="pi pi-plus" class="hidden! lg:inline-flex! ml-2" @click="add" />
                <button type="button" class="avatar avatar-sm lg:hidden! ml-1 border-0 cursor-pointer" aria-label="Usuario" @click="userMenu.toggle($event)">{{ initials }}</button>
                <Menu ref="userMenu" :model="userItems" popup />
            </header>

            <Popover ref="bell">
                <div class="flex flex-col gap-1 w-[min(22rem,calc(100vw-3rem))]">
                    <div class="font-semibold mb-1">Avisos</div>
                    <div v-if="!reminders.length" class="text-muted-color text-sm py-2">No hay nada pendiente. 🎉</div>
                    <div v-for="r in reminders" :key="r.id" class="flex items-start gap-1 -mx-2">
                        <button
                            type="button"
                            class="flex flex-1 min-w-0 items-start gap-3 p-2 rounded-lg text-left border-0 bg-transparent hover:bg-emphasis cursor-pointer text-color"
                            @click="openReminder(r)"
                        >
                            <i class="mt-1" :class="[iconOf(r), LEVEL[r.level]]" />
                            <span class="flex-1 min-w-0">
                                <span class="block font-medium truncate">{{ r.title }}</span>
                                <span class="block text-sm" :class="LEVEL[r.level]">{{ r.detail }}<template v-if="!['budget', 'monthly'].includes(r.type) && r.kind !== 'cat'"> · {{ shortDate(r.date) }}</template></span>
                            </span>
                            <span class="text-sm amount text-right">
                                <span v-for="a in r.amounts" :key="a.currency" class="block">{{ money(a.amount, a.currency) }}</span>
                            </span>
                        </button>
                        <Button v-if="r.dismissable" icon="pi pi-check" text rounded size="small" severity="secondary" class="mt-1" aria-label="Está bien" v-tooltip.left="'Está bien, no avisar más'" @click="dismiss(r)" />
                    </div>
                </div>
            </Popover>

            <div class="ptr" :class="{ spinning: refreshing, ready: pull >= threshold }" :style="{ '--pull': `${pull}px`, opacity: pull ? Math.min(1, pull / 40) : 0 }" aria-hidden="true">
                <i class="pi" :class="refreshing ? 'pi-refresh' : 'pi-arrow-down'" :style="refreshing ? null : { transform: `rotate(${Math.min(1, pull / threshold) * 180}deg)` }" />
            </div>
            <main class="px-3 sm:px-5 md:px-8 pt-1 pb-32 lg:pb-24 max-w-7xl mx-auto" :class="{ pulling: pull > 0 }" :style="pull ? { transform: `translateY(${pull * 0.45}px)` } : null">
                <router-view v-if="catalog.loaded" v-slot="{ Component }">
                    <div :key="`${route.path}:${refreshKey}`" :class="pageAnim">
                        <component :is="Component" />
                    </div>
                </router-view>
                <div v-else class="flex flex-col gap-4">
                    <Skeleton height="9rem" border-radius="18px" />
                    <Skeleton height="20rem" border-radius="18px" />
                </div>
            </main>
        </div>


        <!-- Barra inferior en el celular -->
        <nav class="tabbar hide-on-type slide-up lg:hidden fixed z-20 inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div class="grid grid-cols-5 items-center">
                <template v-for="t in TABS" :key="t.to ?? 'add'">
                    <div v-if="t.add" class="flex justify-center">
                        <Button icon="pi pi-plus" rounded aria-label="Nuevo movimiento" class="fab w-13! h-13! -translate-y-4 text-lg!" @click="add" />
                    </div>
                    <router-link v-else :to="t.to" class="tab" :class="{ 'tab-active': isActive(t.to) }">
                        <i :class="t.icon" class="text-lg" />
                        <span>{{ t.label }}</span>
                    </router-link>
                </template>
                <button type="button" class="tab border-0 bg-transparent" :class="{ 'tab-active': moreActive }" @click="drawer = true">
                    <i class="pi pi-bars text-lg" />
                    <span>Más</span>
                </button>
            </div>
        </nav>

        <TransactionFormDialog v-if="used.add" v-model:visible="adding" :defaults="{ kind: addKind }" @saved="loadReminders" @update:visible="(v) => !v && (addKind = 'expense')" />
        <TransactionFormDialog v-if="used.edit" v-model:visible="editing" :transaction="editTx" @saved="loadReminders" />
        <GlobalSearch v-if="used.search" v-model:visible="searching" :pages="searchPages" @add="onSearchAdd" @open-tx="openTx" />
    </div>
</template>

<style scoped>
.sidebar {
    background: var(--p-surface-0);
    border-right: 1px solid color-mix(in srgb, var(--p-surface-200) 70%, transparent);
}
.app-dark .sidebar {
    background: var(--p-surface-900);
    border-right-color: color-mix(in srgb, var(--p-surface-700) 50%, transparent);
}
.nav-title {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--p-text-muted-color);
    padding: 0 0.75rem 0.35rem;
}
.nav-link {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.6rem 0.75rem;
    border-radius: 0.8rem;
    color: var(--p-text-muted-color);
    font-weight: 550;
    text-decoration: none;
    transition:
        background 0.15s,
        color 0.15s;
}
.nav-link i {
    font-size: 1rem;
    width: 1.1rem;
    text-align: center;
}
.nav-link:hover {
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
}
.nav-active,
.nav-active:hover {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
    font-weight: 700;
}
.beta {
    font-size: 0.65rem;
    font-weight: 700;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--p-primary-color) 14%, transparent);
    color: var(--p-primary-color);
}
.user-card {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.6rem;
    border: 1px solid color-mix(in srgb, var(--p-surface-200) 80%, transparent);
    border-radius: 1rem;
    background: transparent;
    color: var(--p-text-color);
    cursor: pointer;
    font: inherit;
}
.app-dark .user-card {
    border-color: var(--p-surface-700);
}
.user-card:hover {
    background: var(--p-content-hover-background);
}
.avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 0.85rem;
    background: var(--p-primary-600);
    color: #fff;
    font-weight: 700;
    font-size: 0.9rem;
    flex-shrink: 0;
}
.avatar-sm {
    width: 2.15rem;
    height: 2.15rem;
    border-radius: 999px;
    font-size: 0.8rem;
    font-family: inherit;
}
.app-header {
    background: color-mix(in srgb, var(--app-bg) 82%, transparent);
    backdrop-filter: saturate(1.6) blur(14px);
    -webkit-backdrop-filter: saturate(1.6) blur(14px);
    border-bottom: 1px solid transparent;
    transition:
        background-color 0.2s,
        border-color 0.2s;
}
.app-header.scrolled {
    background: var(--app-bg);
    border-bottom-color: var(--p-content-border-color);
}
.tabbar {
    border-radius: 1.4rem;
    background: var(--p-surface-0);
    backdrop-filter: saturate(1.6) blur(16px);
    -webkit-backdrop-filter: saturate(1.6) blur(16px);
    border: 1px solid color-mix(in srgb, var(--p-surface-200) 80%, transparent);
    box-shadow: 0 10px 30px -10px rgb(30 20 60 / 0.25);
}
.app-dark .tabbar {
    background: var(--p-surface-900);
    border-color: var(--p-surface-700);
    box-shadow: 0 10px 30px -8px rgb(0 0 0 / 0.7);
}
.app-dark .tab {
    color: #a39cb8;
}
.app-dark .tab-active {
    color: #c4b5fd;
}
.fab.p-button {
    background: #7c3aed;
    border-color: #7c3aed;
    color: #fff;
    box-shadow: 0 8px 20px -6px rgb(124 58 237 / 0.6);
}
.fab.p-button :deep(.p-button-icon) {
    transition: transform 0.25s;
}
.fab.p-button:hover :deep(.p-button-icon) {
    transform: rotate(90deg);
}
.fab.p-button:not(:disabled):hover {
    background: #6d28d9;
    border-color: #6d28d9;
    color: #fff;
}
.app-dark .fab.p-button {
    box-shadow: 0 8px 22px -6px rgb(0 0 0 / 0.8);
}
.tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
    padding: 0.6rem 0 0.55rem;
    font-size: 0.68rem;
    font-weight: 550;
    color: var(--p-text-muted-color);
    text-decoration: none;
    cursor: pointer;
    font-family: inherit;
}
.tab-active {
    color: var(--p-primary-color);
    font-weight: 700;
}
.tab i {
    transition: transform 0.15s;
}
.slide-up {
    animation: slide-up 0.5s cubic-bezier(0.2, 1, 0.3, 1) both;
}
@keyframes slide-up {
    from {
        transform: translateY(120%);
    }
}
.tab {
    position: relative;
}
.tab::after {
    content: '';
    position: absolute;
    bottom: 0.2rem;
    left: 50%;
    width: 4px;
    height: 4px;
    border-radius: 999px;
    background: currentColor;
    transform: translateX(-50%) scale(0);
    transition: transform 0.2s;
}
.tab-active::after {
    transform: translateX(-50%) scale(1);
}
.tab:active i {
    transform: scale(0.85);
}
.tab-active i {
    transform: translateY(-1px);
}
/* Tirar para actualizar */
.ptr {
    position: fixed;
    left: 50%;
    top: 0;
    z-index: 30;
    width: 2.5rem;
    height: 2.5rem;
    margin-left: -1.25rem;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    background: var(--p-surface-0);
    color: var(--p-primary-color);
    box-shadow: 0 6px 18px rgb(76 29 149 / 0.18);
    transform: translateY(calc(var(--pull) - 1.5rem));
    pointer-events: none;
}
.app-dark .ptr {
    background: var(--p-surface-800);
}
.ptr i {
    transition: transform 0.15s ease;
}
.ptr.ready {
    background: var(--p-primary-600);
    color: #fff;
}
.ptr.spinning i {
    animation: ptr-spin 0.7s linear infinite;
}
main {
    transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
}
main.pulling {
    transition: none;
}
@keyframes ptr-spin {
    to {
        transform: rotate(360deg);
    }
}
</style>
