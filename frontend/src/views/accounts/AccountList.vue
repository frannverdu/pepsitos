<script setup>
import Spot from '@/components/art/Spot.vue';
import AccountFormDialog from '@/components/AccountFormDialog.vue';
import Sparkline from '@/components/Sparkline.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { accountType, money } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Cuentas como tarjetas: saldo, cómo cambió en los últimos 30 días y un gráfico chico.
const route = useRoute();
const router = useRouter();
const { catalog } = useCatalog();
const dialog = ref(Boolean(route.query.nueva));
const editing = ref(null);

const active = computed(() => catalog.accounts.filter((a) => !a.archived));
const archived = computed(() => catalog.accounts.filter((a) => a.archived));
const showArchived = ref(false);

const totals = computed(() => {
    const out = {};
    for (const a of active.value) out[a.currency] = (out[a.currency] ?? 0) + a.balance;
    return out;
});

// La tendencia se vuelve a pedir cada vez que cambian las cuentas o los movimientos.
const trend = ref(null);
watch(
    () => catalog.version,
    async () => {
        trend.value = await apiService.getAccountTrend().catch(() => null);
    },
    { immediate: true }
);
const trendOf = (a) => trend.value?.items[a.id] ?? null;
// Solo se muestra el gráfico si el saldo se movió en el período.
const moved = (t) => t && t.points.some((p) => p !== t.points[0]);

function open(account) {
    editing.value = account;
    dialog.value = true;
}
const goTo = (a) => router.push({ path: '/movimientos', query: { cuenta: a.id } });
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <div class="stat-row">
                <span v-for="(v, cur) in totals" :key="cur" class="stat-pill"><small>Total en {{ cur }}</small><b>{{ money(v, cur) }}</b></span>
            </div>
            <div class="page-actions"><Button label="Agregar cuenta" icon="pi pi-plus" aria-label="Agregar cuenta" @click="open(null)" /></div>
        </div>

        <Card v-if="!catalog.accounts.length">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="wallet" />
                    <div class="font-semibold">Todavía no cargaste cuentas</div>
                    <p class="text-muted-color m-0 max-w-md">Agregá tu banco, billetera virtual o efectivo para ver cuánto tenés en cada lugar.</p>
                    <Button label="Agregar cuenta" icon="pi pi-plus" @click="open(null)" />
                </div>
            </template>
        </Card>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 stagger">
            <Card v-for="a in active" :key="a.id" class="account cursor-pointer" role="link" tabindex="0" @click="goTo(a)" @keydown.enter="goTo(a)">
                <template #content>
                    <div class="flex flex-col gap-3">
                        <div class="flex items-center gap-3">
                            <span class="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0" :style="{ background: a.color ?? 'var(--p-primary-color)' }">
                                <i :class="accountType(a.type).icon" />
                            </span>
                            <div class="flex-1 min-w-0">
                                <div class="font-semibold truncate">{{ a.name }}</div>
                                <small class="text-muted-color">{{ accountType(a.type).label }} · {{ a.currency }}</small>
                            </div>
                            <Button icon="pi pi-pencil" text rounded severity="secondary" :aria-label="`Editar ${a.name}`" @click.stop="open(a)" />
                        </div>
                        <div class="flex items-end justify-between gap-3">
                            <div class="flex flex-col min-w-0">
                                <span class="amount text-2xl font-semibold" :class="{ 'text-red-500': a.balance < 0 }">{{ money(a.balance, a.currency) }}</span>
                                <small v-if="trendOf(a) && trendOf(a).change" class="amount" :class="trendOf(a).change > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500'">
                                    {{ trendOf(a).change > 0 ? '+' : '−' }}{{ money(Math.abs(trendOf(a).change), a.currency) }} en 30 días
                                </small>
                                <small v-else-if="trend" class="text-muted-color">Sin cambios en 30 días</small>
                            </div>
                            <div class="w-28 shrink-0">
                                <Sparkline v-if="moved(trendOf(a))" :points="trendOf(a).points" :color="a.color ?? 'var(--p-primary-color)'" :height="44" />
                            </div>
                        </div>
                    </div>
                </template>
            </Card>
        </div>

        <div v-if="archived.length" class="flex flex-col gap-2">
            <Button :label="showArchived ? 'Ocultar archivadas' : `Archivadas (${archived.length})`" :icon="showArchived ? 'pi pi-chevron-up' : 'pi pi-chevron-down'" text severity="secondary" size="small" class="self-start" @click="showArchived = !showArchived" />
            <div v-if="showArchived" class="flex flex-wrap gap-2">
                <Button v-for="a in archived" :key="a.id" :label="`${a.name} · ${money(a.balance, a.currency)}`" severity="secondary" outlined size="small" @click="open(a)" />
            </div>
        </div>

        <AccountFormDialog v-model:visible="dialog" :account="editing" />
    </div>
</template>

<style scoped>
.account {
    transition:
        transform 0.15s,
        box-shadow 0.15s;
}
.account:hover {
    transform: translateY(-2px);
}
.account:focus-visible {
    outline: 2px solid var(--p-primary-color);
    outline-offset: 2px;
}
</style>
