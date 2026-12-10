<script setup>
import TransactionFormDialog from '@/components/TransactionFormDialog.vue';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDarkMode } from './useDarkMode';

const route = useRoute();
const router = useRouter();
const { user, logout } = useAuthStore();
const { catalog, reload } = useCatalog();
const { dark, toggle: toggleDark } = useDarkMode();

const drawer = ref(false);
const adding = ref(false);

const NAV = [
    { label: 'Resumen', icon: 'pi pi-chart-pie', to: '/' },
    { label: 'Movimientos', icon: 'pi pi-list', to: '/movimientos' },
    { label: 'Tarjetas', icon: 'pi pi-credit-card', to: '/tarjetas' },
    { label: 'Cuentas', icon: 'pi pi-wallet', to: '/cuentas' },
    { label: 'Ajustes', icon: 'pi pi-cog', to: '/ajustes' }
];

const isActive = (to) => (to === '/' ? route.path === '/' : route.path.startsWith(to));
const menu = computed(() =>
    NAV.map((n) => ({
        ...n,
        class: isActive(n.to) ? 'nav-active' : '',
        command: () => {
            router.push(n.to);
            drawer.value = false;
        }
    }))
);

const userMenu = ref();
const userItems = [{ label: 'Cerrar sesión', icon: 'pi pi-sign-out', command: () => { logout(); router.push('/auth/login'); } }];

watch(() => route.fullPath, () => (drawer.value = false));
onMounted(() => reload().catch(() => {}));

const canAdd = computed(() => catalog.accounts.length > 0 || catalog.cards.length > 0);
</script>

<template>
    <div class="min-h-screen">
        <!-- Menú lateral en pantallas grandes -->
        <aside class="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col gap-4 p-4 border-r border-surface bg-surface-0 dark:bg-surface-900">
            <div class="flex items-center gap-2 px-2 py-1 text-xl font-semibold">
                <img src="/icon.svg" alt="" width="32" height="32" />
                Finanzas
            </div>
            <Menu :model="menu" class="w-full border-0! bg-transparent!" />
        </aside>

        <Drawer v-model:visible="drawer" header="Finanzas" class="w-72!">
            <Menu :model="menu" class="w-full border-0!" />
        </Drawer>

        <div class="lg:ml-64">
            <header class="sticky top-0 z-10 flex items-center gap-2 px-4 py-3 bg-surface-0/90 dark:bg-surface-900/90 backdrop-blur border-b border-surface">
                <Button class="lg:hidden!" icon="pi pi-bars" text rounded aria-label="Menú" @click="drawer = true" />
                <h1 class="m-0 text-lg font-semibold flex-1">{{ route.meta.title }}</h1>
                <Button :icon="dark ? 'pi pi-sun' : 'pi pi-moon'" text rounded severity="secondary" aria-label="Modo oscuro" @click="toggleDark" />
                <Button :label="user?.name" icon="pi pi-user" text severity="secondary" class="hidden! sm:inline-flex!" @click="userMenu.toggle($event)" />
                <Button icon="pi pi-user" text rounded severity="secondary" class="sm:hidden!" aria-label="Usuario" @click="userMenu.toggle($event)" />
                <Menu ref="userMenu" :model="userItems" popup />
            </header>

            <main class="p-4 md:p-6 pb-28 max-w-7xl mx-auto">
                <router-view v-if="catalog.loaded" />
                <div v-else class="flex flex-col gap-4">
                    <Skeleton height="6rem" />
                    <Skeleton height="20rem" />
                </div>
            </main>
        </div>

        <Button
            v-if="canAdd"
            icon="pi pi-plus"
            rounded
            size="large"
            class="fixed! right-5 bottom-5 z-20 shadow-lg w-14! h-14!"
            aria-label="Nuevo movimiento"
            v-tooltip.left="'Nuevo movimiento'"
            @click="adding = true"
        />
        <TransactionFormDialog v-model:visible="adding" />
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
</style>
