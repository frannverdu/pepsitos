<script setup>
import Spot from '@/components/art/Spot.vue';
import CatDot from '@/components/CatDot.vue';
import RecurringFormDialog from '@/components/RecurringFormDialog.vue';
import { apiService } from '@/service/api';
import { emojiOf, useCatalog } from '@/service/catalog';
import { categoryLabel, daysFromToday, frequencyText, money, shortDate } from '@/utils/format';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref } from 'vue';

const toast = useToast();
const { catalog, reload } = useCatalog();

const items = ref([]);
const loading = ref(true);
const dialog = ref(false);
const editing = ref(null);

async function load() {
    loading.value = true;
    try {
        items.value = await apiService.getRecurring();
    } finally {
        loading.value = false;
    }
}
onMounted(load);

const due = computed(() => items.value.filter((r) => r.due));
const active = computed(() => items.value.filter((r) => r.active && !r.due));
const inactive = computed(() => items.value.filter((r) => !r.active));

// Total mensual aproximado por moneda de los gastos activos.
const monthly = computed(() => {
    const out = {};
    for (const r of items.value) {
        if (!r.active || r.kind !== 'expense') continue;
        const factor = r.frequency === 'monthly' ? 1 / r.interval : r.frequency === 'yearly' ? 1 / (12 * r.interval) : 52 / 12 / r.interval;
        out[r.currency] = (out[r.currency] ?? 0) + r.amount * factor;
    }
    return out;
});
// Con pesos y dólares, el total junto en pesos con el dólar MEP.
const mep = ref(null);
onMounted(() => apiService.getMep().then((m) => (mep.value = m)).catch(() => {}));
const combined = computed(() => {
    const curs = Object.keys(monthly.value);
    if (curs.length < 2 || curs.some((c) => c !== 'ARS' && c !== 'USD') || !mep.value) return null;
    return (monthly.value.ARS ?? 0) + (monthly.value.USD ?? 0) * mep.value.rate;
});

function when(r) {
    const d = daysFromToday(r.nextDate);
    if (d < 0) return `desde el ${shortDate(r.nextDate)}`;
    if (d === 0) return 'hoy';
    if (d === 1) return 'mañana';
    if (d < 30) return `en ${d} días`;
    return shortDate(r.nextDate);
}

function open(r) {
    editing.value = r;
    dialog.value = true;
}

// Registrar con el monto real (si cambió) o saltear este mes.
const registering = ref(null);
async function register() {
    const r = registering.value;
    try {
        await apiService.registerRecurring(r.id, { amount: r.amount, date: r.date, ...(r.charged ? { charged: r.charged } : {}) });
        toast.add({ severity: 'success', summary: `${r.description} cargado`, life: 2000 });
        registering.value = null;
        await Promise.all([load(), reload()]);
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
async function skip(r) {
    await apiService.skipRecurring(r.id);
    toast.add({ severity: 'info', summary: `${r.description}: salteado`, life: 2000 });
    await Promise.all([load(), reload()]);
}
async function saved() {
    await Promise.all([load(), reload()]);
}
const canAdd = computed(() => catalog.accounts.length || catalog.cards.length);
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <div class="stat-row">
                <span v-if="combined !== null" class="stat-pill" v-tooltip.bottom="`Dólares al MEP ${money(mep.rate, 'ARS')}`">
                    <small>Total por mes ≈</small><b>{{ money(combined, 'ARS') }}</b>
                </span>
                <span v-for="(v, cur) in monthly" :key="cur" class="stat-pill"><small>Por mes en {{ cur }}</small><b>{{ money(v, cur) }}</b></span>
            </div>
            <div class="page-actions"><Button label="Nuevo gasto fijo" icon="pi pi-plus" aria-label="Nuevo gasto fijo" :disabled="!canAdd" @click="open(null)" /></div>
        </div>

        <div v-if="loading" class="flex flex-col gap-3"><Skeleton v-for="i in 3" :key="i" height="4rem" /></div>

        <template v-else>
            <Card v-if="!items.length">
                <template #content>
                    <div class="text-center py-6 flex flex-col items-center gap-3">
                        <Spot name="replay" />
                        <div class="font-semibold">Todavía no cargaste gastos fijos</div>
                        <p class="text-muted-color m-0 max-w-md">Alquiler, expensas, servicios, suscripciones (también en dólares), el sueldo... Se cargan solos o te avisan cuando toca pagarlos.</p>
                    </div>
                </template>
            </Card>

            <section v-if="due.length" class="flex flex-col gap-2">
                <h2 class="text-base font-semibold m-0 flex items-center gap-2"><i class="pi pi-exclamation-circle text-orange-500" />Para cargar</h2>
                <div v-for="r in due" :key="r.id" class="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/30">
                    <div class="flex-1 min-w-48">
                        <div class="font-semibold">{{ r.description }}</div>
                        <div class="text-sm text-muted-color">{{ when(r) }} · {{ r.cardName ?? r.accountName }}</div>
                    </div>
                    <span class="amount font-semibold">{{ money(r.amount, r.currency) }}</span>
                    <div class="flex gap-2">
                        <Button label="Cargar" icon="pi pi-check" size="small" @click="registering = { ...r, date: r.nextDate }" />
                        <Button label="Saltear" severity="secondary" outlined size="small" @click="skip(r)" />
                    </div>
                </div>
            </section>

            <section v-for="group in [{ title: 'Activos', rows: active }, { title: 'Pausados o terminados', rows: inactive }]" v-show="group.rows.length" :key="group.title" class="flex flex-col gap-2">
                <h2 class="text-base font-semibold m-0">{{ group.title }}</h2>
                <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
                    <template #content>
                        <button
                            v-for="r in group.rows"
                            :key="r.id"
                            type="button"
                            class="flex items-center gap-3 px-4 py-3 w-full text-left border-0 border-b border-surface last:border-b-0 bg-transparent hover:bg-emphasis cursor-pointer text-color"
                            :class="{ 'opacity-60': !r.active }"
                            @click="open(r)"
                        >
                            <CatDot v-if="emojiOf(r.categoryId)" :color="r.categoryColor" :emoji="emojiOf(r.categoryId)" size="lg" />
                            <span v-else class="flex items-center justify-center w-10 h-10 rounded-full shrink-0 text-white" :style="{ background: r.categoryColor || '#94a3b8' }">
                                <i :class="r.cardId ? 'pi pi-credit-card' : r.kind === 'income' ? 'pi pi-arrow-down-left' : 'pi pi-wallet'" />
                            </span>
                            <span class="flex-1 min-w-0">
                                <span class="flex items-center gap-2">
                                    <span class="font-medium truncate">{{ r.description }}</span>
                                    <Tag v-if="!r.autoCreate" value="Manual" severity="secondary" class="text-xs!" />
                                </span>
                                <span class="block text-xs text-muted-color line-clamp-2">
                                    {{ frequencyText(r.frequency, r.interval) }} · {{ r.active ? `próximo ${when(r)}` : r.endDate ? `terminó el ${shortDate(r.endDate)}` : 'pausado' }} · {{ categoryLabel(r.categoryName, r.categoryParentName) }}
                                </span>
                            </span>
                            <span class="text-right shrink-0">
                                <span class="block amount font-semibold" :class="{ 'text-green-600 dark:text-green-400': r.kind === 'income' }">{{ r.kind === 'income' ? '+' : '' }}{{ money(r.amount, r.currency) }}</span>
                                <span v-if="r.chargeCurrency !== r.currency" class="block text-xs text-muted-color">se paga en {{ r.chargeCurrency }}</span>
                            </span>
                        </button>
                    </template>
                </Card>
            </section>
        </template>

        <RecurringFormDialog v-model:visible="dialog" :recurring="editing" @saved="saved" />

        <Dialog :visible="Boolean(registering)" modal :header="`Cargar ${registering?.description ?? ''}`" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (registering = null)">
            <form v-if="registering" class="flex flex-col gap-4" @submit.prevent="register">
                <div class="flex flex-col gap-2">
                    <label for="reg-amount">Monto ({{ registering.currency }})</label>
                    <InputNumber inputId="reg-amount" v-model="registering.amount" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid autofocus />
                    <small class="text-muted-color">Si este mes vino distinto, cambialo acá. El gasto fijo sigue con su monto habitual.</small>
                </div>
                <div v-if="registering.chargeCurrency !== registering.currency" class="flex flex-col gap-2">
                    <label for="reg-charged">Te cobraron en {{ registering.chargeCurrency }}</label>
                    <InputNumber inputId="reg-charged" v-model="registering.charged" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid />
                    <small class="text-muted-color">Vacío: se calcula con el dólar MEP del día.</small>
                </div>
                <div class="flex justify-end gap-2">
                    <Button label="Cancelar" severity="secondary" outlined @click="registering = null" />
                    <Button type="submit" label="Cargar" icon="pi pi-check" />
                </div>
            </form>
        </Dialog>
    </div>
</template>
