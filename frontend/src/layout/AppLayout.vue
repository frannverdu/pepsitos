<script setup>
import TransactionFormDialog from '@/components/TransactionFormDialog.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { useReminders } from '@/service/reminders';
import { signOut } from '@/service/session';
import { money, shortDate } from '@/utils/format';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDarkMode } from './useDarkMode';

const route = useRoute();
const router = useRouter();
const { user, setUser } = useAuthStore();
const { catalog, reload } = useCatalog();
const { dark, toggle: toggleDark } = useDarkMode();

const drawer = ref(false);
const adding = ref(false);

const NAV = [
    { label: 'Resumen', icon: 'pi pi-chart-pie', to: '/' },
    { label: 'Movimientos', icon: 'pi pi-list', to: '/movimientos' },
    { label: 'Tarjetas', icon: 'pi pi-credit-card', to: '/tarjetas' },
    { label: 'Cuentas', icon: 'pi pi-wallet', to: '/cuentas' },
    { separator: true },
    { label: 'Presupuestos', icon: 'pi pi-chart-bar', to: '/presupuestos' },
    { label: 'Gastos fijos', icon: 'pi pi-replay', to: '/recurrentes' },
    { label: 'Metas de ahorro', icon: 'pi pi-flag', to: '/metas' },
    { label: 'Patrimonio', icon: 'pi pi-building', to: '/patrimonio', beta: true },
    { label: 'Reportes', icon: 'pi pi-chart-line', to: '/reportes' },
    { label: 'Importar resumen', icon: 'pi pi-file-import', to: '/importar' },
    { separator: true },
    { label: 'Ajustes', icon: 'pi pi-cog', to: '/ajustes' }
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
const menu = computed(() =>
    NAV.map((n) =>
        n.separator
            ? n
            : {
                  ...n,
                  class: isActive(n.to) ? 'nav-active' : '',
                  command: () => {
                      router.push(n.to);
                      drawer.value = false;
                  }
              }
    )
);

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

const canAdd = computed(() => catalog.accounts.length > 0 || catalog.cards.length > 0);
function add() {
    if (canAdd.value) adding.value = true;
    else router.push('/cuentas');
}
const showBack = computed(() => ['card', 'statement'].includes(route.name));
</script>

<template>
    <div class="min-h-screen">
        <!-- Menú lateral en pantallas grandes -->
        <aside class="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col gap-4 p-4 border-r border-surface bg-surface-0 dark:bg-surface-900 overflow-y-auto">
            <div class="flex items-center gap-2 px-2 py-1 text-xl font-semibold">
                <img src="/icon.svg" alt="" width="32" height="32" />
                Finanzas
            </div>
            <Menu :model="menu" class="w-full border-0! bg-transparent!">
                <template #item="{ item, props: p }">
                    <a v-bind="p.action" class="flex items-center gap-2">
                        <span :class="item.icon" class="p-menu-item-icon" />
                        <span class="p-menu-item-label">{{ item.label }}</span>
                        <Tag v-if="item.beta" value="Beta" severity="secondary" class="ml-auto text-xs!" />
                    </a>
                </template>
            </Menu>
        </aside>

        <Drawer v-model:visible="drawer" header="Finanzas" position="right" class="w-72!">
            <Menu :model="menu" class="w-full border-0!">
                <template #item="{ item, props: p }">
                    <a v-bind="p.action" class="flex items-center gap-2 py-3!">
                        <span :class="item.icon" class="p-menu-item-icon" />
                        <span class="p-menu-item-label">{{ item.label }}</span>
                        <Tag v-if="item.beta" value="Beta" severity="secondary" class="ml-auto text-xs!" />
                    </a>
                </template>
            </Menu>
        </Drawer>

        <div class="lg:ml-64">
            <header class="sticky top-0 z-10 flex items-center gap-1 px-3 sm:px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pb-3 bg-surface-0/90 dark:bg-surface-900/90 backdrop-blur border-b border-surface">
                <Button v-if="showBack" icon="pi pi-arrow-left" text rounded severity="secondary" aria-label="Volver" @click="router.back()" />
                <h1 class="m-0 text-lg font-semibold flex-1 truncate pl-1">{{ route.meta.title }}</h1>
                <OverlayBadge v-if="reminders.length" :value="reminders.length" :severity="urgent ? 'danger' : 'info'" size="small" class="mr-1">
                    <Button icon="pi pi-bell" text rounded severity="secondary" aria-label="Avisos" @click="bell.toggle($event)" />
                </OverlayBadge>
                <Button v-else icon="pi pi-bell" text rounded severity="secondary" aria-label="Avisos" @click="bell.toggle($event)" />
                <Button :icon="dark ? 'pi pi-sun' : 'pi pi-moon'" text rounded severity="secondary" aria-label="Modo oscuro" @click="toggleDark" />
                <Button :label="user?.name" icon="pi pi-user" text severity="secondary" class="hidden! sm:inline-flex!" @click="userMenu.toggle($event)" />
                <Button icon="pi pi-user" text rounded severity="secondary" class="sm:hidden!" aria-label="Usuario" @click="userMenu.toggle($event)" />
                <Menu ref="userMenu" :model="userItems" popup />
            </header>

            <Popover ref="bell">
                <div class="flex flex-col gap-1 w-[min(22rem,calc(100vw-3rem))]">
                    <div class="font-semibold mb-1">Avisos</div>
                    <div v-if="!reminders.length" class="text-muted-color text-sm py-2">No hay nada pendiente.</div>
                    <div v-for="r in reminders" :key="r.id" class="flex items-start gap-1 -mx-2">
                        <button
                            type="button"
                            class="flex flex-1 min-w-0 items-start gap-3 p-2 rounded-md text-left border-0 bg-transparent hover:bg-emphasis cursor-pointer text-color"
                            @click="openReminder(r)"
                        >
                            <i class="mt-1" :class="[iconOf(r), LEVEL[r.level]]" />
                            <span class="flex-1 min-w-0">
                                <span class="block font-medium truncate">{{ r.title }}</span>
                                <span class="block text-sm" :class="LEVEL[r.level]">{{ r.detail }}<template v-if="r.type !== 'budget' && r.kind !== 'cat'"> · {{ shortDate(r.date) }}</template></span>
                            </span>
                            <span class="text-sm amount text-right">
                                <span v-for="a in r.amounts" :key="a.currency" class="block">{{ money(a.amount, a.currency) }}</span>
                            </span>
                        </button>
                        <Button v-if="r.dismissable" icon="pi pi-check" text rounded size="small" severity="secondary" class="mt-1" aria-label="Está bien" v-tooltip.left="'Está bien, no avisar más'" @click="dismiss(r)" />
                    </div>
                </div>
            </Popover>

            <main class="p-3 sm:p-4 md:p-6 pb-28 lg:pb-24 max-w-7xl mx-auto">
                <router-view v-if="catalog.loaded" />
                <div v-else class="flex flex-col gap-4">
                    <Skeleton height="6rem" />
                    <Skeleton height="20rem" />
                </div>
            </main>
        </div>

        <!-- Botón flotante en pantallas grandes -->
        <Button
            icon="pi pi-plus"
            rounded
            size="large"
            class="hidden! lg:inline-flex! fixed! right-6 bottom-6 z-20 shadow-lg w-14! h-14!"
            aria-label="Nuevo movimiento"
            v-tooltip.left="'Nuevo movimiento'"
            @click="add"
        />

        <!-- Barra inferior en el celular -->
        <nav class="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-surface-0/95 dark:bg-surface-900/95 backdrop-blur border-t border-surface pb-[env(safe-area-inset-bottom)]">
            <div class="grid grid-cols-5 items-end">
                <template v-for="t in TABS" :key="t.to ?? 'add'">
                    <div v-if="t.add" class="flex justify-center">
                        <Button icon="pi pi-plus" rounded aria-label="Nuevo movimiento" class="w-14! h-14! -translate-y-3 shadow-lg" @click="add" />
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

        <TransactionFormDialog v-model:visible="adding" @saved="loadReminders" />
    </div>
</template>

<style scoped>
:deep(.nav-active > .p-menu-item-content) {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}
:deep(.nav-active .p-menu-item-icon),
:deep(.nav-active .p-menu-item-label) {
    color: var(--p-highlight-color);
}
.tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
    padding: 0.55rem 0 0.5rem;
    font-size: 0.7rem;
    color: var(--p-text-muted-color);
    text-decoration: none;
    cursor: pointer;
}
.tab-active {
    color: var(--p-primary-color);
    font-weight: 600;
}
</style>
