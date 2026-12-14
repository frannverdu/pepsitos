<script setup>
import Spot from '@/components/art/Spot.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { usePrefs } from '@/service/prefs';
import { useDarkMode } from '@/layout/useDarkMode';
import { ASSET_TYPES, assetType, CURRENCIES, money, monthName, shortDate, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref } from 'vue';
import VueApexCharts from '@/components/LazyChart.vue';

// Patrimonio (beta): inversiones y bienes con su valor a lo largo del tiempo.
const toast = useToast();
const confirm = useConfirm();
const { user } = useAuthStore();
const { dark } = useDarkMode();

const prefs = usePrefs();

const assets = ref([]);
const overview = ref(null);
const loading = ref(true);
async function load() {
    loading.value = !overview.value;
    try {
        [assets.value, overview.value] = await Promise.all([apiService.getAssets(), apiService.getAssetsOverview(prefs.assetsCurrency)]);
    } finally {
        loading.value = false;
    }
}
onMounted(load);

// Ver todo en pesos o en dólares (con el dólar MEP).
const VIEW_CURRENCIES = ['ARS', 'USD'];
const base = computed(() => overview.value?.currency ?? overview.value?.baseCurrency ?? 'ARS');
const switching = ref(false);
async function setView(c) {
    if (!c || c === base.value) return;
    prefs.assetsCurrency = c;
    switching.value = true;
    try {
        overview.value = await apiService.getAssetsOverview(c);
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    } finally {
        switching.value = false;
    }
}
const mepText = computed(() => {
    const m = overview.value?.mep;
    if (!m) return null;
    const rate = money(m.rate, 'ARS');
    if (m.source === 'api') {
        const at = m.updatedAt ? new Date(m.updatedAt) : null;
        const when = at && !Number.isNaN(at.getTime()) ? ` · ${at.toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
        return `Dólar MEP ${rate}${when}`;
    }
    return `Dólar ${rate} (última cotización guardada: no se pudo traer el MEP)`;
});
// Valor de un bien en la moneda elegida, si es otra.
const converted = (a) => (a.currency !== base.value && overview.value?.values?.[a.id] != null ? overview.value.values[a.id] : null);

// Moneda del bien: pesos, dólares u otra (cripto, euros...).
const curMode = computed({
    get: () => (['ARS', 'USD'].includes(dialog.value?.currency) ? dialog.value.currency : 'Otra'),
    set: (v) => {
        if (!v) return;
        dialog.value.currency = v === 'Otra' ? (['ARS', 'USD'].includes(dialog.value.currency) ? 'USDT' : dialog.value.currency) : v;
    }
});
const byType = computed(() => {
    const groups = new Map();
    for (const a of assets.value.filter((x) => !x.archived)) {
        if (!groups.has(a.type)) groups.set(a.type, []);
        groups.get(a.type).push(a);
    }
    return ASSET_TYPES.filter((t) => groups.has(t.value)).map((t) => ({ ...t, items: groups.get(t.value) }));
});
const archived = computed(() => assets.value.filter((a) => a.archived));

const donut = computed(() => {
    const rows = overview.value?.byType ?? [];
    return {
        series: rows.map((r) => r.total),
        options: {
            chart: { type: 'donut', background: 'transparent', fontFamily: 'inherit' },
            theme: { mode: dark.value ? 'dark' : 'light' },
            labels: rows.map((r) => assetType(r.type).label),
            colors: rows.map((r) => assetType(r.type).color),
            legend: { position: 'bottom', labels: { colors: dark.value ? '#d4d4d8' : '#475569' } },
            dataLabels: { enabled: false },
            stroke: { width: 2, colors: [dark.value ? '#1a1626' : '#ffffff'] },
            tooltip: { y: { formatter: (v) => money(v, base.value) } }
        }
    };
});
const evolution = computed(() => {
    const h = overview.value?.history ?? [];
    const muted = dark.value ? '#a1a1aa' : '#64748b';
    return {
        series: [{ name: 'Patrimonio', data: h.map((x) => x.total) }],
        options: {
            chart: { type: 'area', background: 'transparent', fontFamily: 'inherit', toolbar: { show: false }, zoom: { enabled: false } },
            theme: { mode: dark.value ? 'dark' : 'light' },
            colors: ['#7c3aed'],
            stroke: { curve: 'smooth', width: 2 },
            fill: { type: 'gradient', gradient: { opacityFrom: 0.35, opacityTo: 0.02 } },
            dataLabels: { enabled: false },
            grid: { borderColor: dark.value ? '#3f3f46' : '#e2e8f0' },
            xaxis: { categories: h.map((x) => monthName(x.month).slice(0, 3)), labels: { style: { colors: muted } } },
            yaxis: { labels: { style: { colors: muted }, formatter: (v) => compact(v) } },
            tooltip: { y: { formatter: (v) => money(v, base.value) } }
        }
    };
});
function compact(v) {
    return new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

// Alta y edición. Con cantidad y precio el valor se calcula solo.
const dialog = ref(null);
function openNew() {
    dialog.value = { name: '', type: 'fci', currency: user.value?.baseCurrency ?? 'ARS', quantity: null, unitPrice: null, value: null, invested: null, ticker: '', note: '', date: new Date() };
}
async function openEdit(a) {
    const full = await apiService.getAsset(a.id);
    dialog.value = { ...full, date: new Date() };
}
const byUnits = computed(() => ['fci', 'crypto', 'stock', 'bond'].includes(dialog.value?.type));
const computedValue = computed(() => {
    const d = dialog.value;
    return d && d.quantity != null && d.unitPrice != null ? Math.round(d.quantity * d.unitPrice * 100) / 100 : null;
});
async function save() {
    const d = dialog.value;
    const body = { name: d.name, type: d.type, currency: d.currency, invested: d.invested ?? null, ticker: d.ticker, note: d.note, date: toDateStr(d.date) };
    if (byUnits.value && computedValue.value !== null) Object.assign(body, { quantity: d.quantity, unitPrice: d.unitPrice });
    else body.value = d.value;
    if (body.value == null && body.quantity == null) return toast.add({ severity: 'warn', summary: 'Cargá el valor, o la cantidad y el precio', life: 3000 });
    try {
        if (d.id) await apiService.updateAsset(d.id, body);
        else await apiService.createAsset(body);
        dialog.value = null;
        await load();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
function remove() {
    const d = dialog.value;
    confirm.require({
        header: 'Borrar',
        message: `¿Borrar ${d.name} y su historial de valores?`,
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteAsset(d.id);
            dialog.value = null;
            await load();
        }
    });
}
async function toggleArchive() {
    await apiService.updateAsset(dialog.value.id, { archived: !dialog.value.archived });
    dialog.value = null;
    await load();
}
async function removeValuation(v) {
    try {
        const a = await apiService.deleteValuation(dialog.value.id, v.date);
        dialog.value = { ...a, date: dialog.value.date };
        await load();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <p class="text-muted-color m-0 flex-1 min-w-0 text-sm">
                <Tag value="Beta" class="mr-1" /> Inversiones y bienes: actualizá su valor cada tanto y se suman a tu patrimonio.
            </p>
            <div class="page-actions">
                <Button label="Agregar" icon="pi pi-plus" @click="openNew" />
            </div>
        </div>

        <div v-if="loading" class="grid grid-cols-1 lg:grid-cols-3 gap-4"><Skeleton v-for="i in 3" :key="i" height="12rem" /></div>

        <Card v-else-if="!assets.length">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="building" />
                    <div class="font-semibold">Todavía no cargaste nada</div>
                    <p class="text-muted-color m-0 max-w-md">FCI, cripto, acciones y CEDEARs, bonos, plazos fijos, tu casa, el auto... Para lo que cotiza, cargá la cantidad y el precio; para el resto, el valor estimado.</p>
                </div>
            </template>
        </Card>

        <template v-else-if="overview">
            <Message v-if="overview.missingRates.length" severity="warn">
                No se pudo obtener la cotización de {{ overview.missingRates.join(', ') }}: esos valores no se suman por ahora.
            </Message>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 stagger">
                <Card>
                    <template #content>
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-muted-color text-sm">Total en</span>
                            <SelectButton
                                :modelValue="base"
                                :options="VIEW_CURRENCIES"
                                :allowEmpty="false"
                                aria-label="Ver en pesos o en dólares"
                                size="small"
                                class="view-cur"
                                @update:modelValue="setView"
                            />
                        </div>
                        <div class="text-2xl font-semibold amount mt-1 transition-opacity" :class="{ 'opacity-50': switching }">{{ money(overview.total, base) }}</div>
                        <div v-if="mepText" class="text-xs text-muted-color mt-1 mep-line">{{ mepText }}</div>
                        <div v-if="overview.invested" class="text-sm mt-2" :class="overview.gain >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500'">
                            {{ overview.gain >= 0 ? '+' : '' }}{{ money(overview.gain, base) }} sobre lo invertido
                        </div>
                        <VueApexCharts v-if="overview.byType.length" type="donut" height="240" :options="donut.options" :series="donut.series" class="mt-2" />
                    </template>
                </Card>
                <Card class="lg:col-span-2">
                    <template #title>Evolución</template>
                    <template #content>
                        <VueApexCharts type="area" height="280" :options="evolution.options" :series="evolution.series" />
                    </template>
                </Card>
            </div>

            <section v-for="g in byType" :key="g.value" class="flex flex-col gap-2">
                <h2 class="text-base font-semibold m-0 flex items-center gap-2"><i :class="g.icon" :style="{ color: g.color }" />{{ g.label }}</h2>
                <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
                    <template #content>
                        <button
                            v-for="a in g.items"
                            :key="a.id"
                            type="button"
                            class="flex items-center gap-3 px-4 py-3 w-full text-left border-0 border-b border-surface last:border-b-0 bg-transparent hover:bg-emphasis cursor-pointer text-color"
                            @click="openEdit(a)"
                        >
                            <span class="flex-1 min-w-0">
                                <span class="block font-medium truncate">{{ a.name }} <span v-if="a.ticker" class="text-muted-color text-sm">{{ a.ticker }}</span></span>
                                <span class="block text-xs text-muted-color truncate">
                                    <template v-if="a.quantity != null">{{ a.quantity.toLocaleString('es-AR', { maximumFractionDigits: 8 }) }} × {{ money(a.unitPrice, a.currency) }} · </template>actualizado {{ shortDate(a.updatedAt.slice(0, 10)) }}
                                </span>
                            </span>
                            <span class="text-right shrink-0">
                                <span class="block amount font-semibold">{{ money(a.value, a.currency) }}</span>
                                <span v-if="converted(a) !== null" class="block text-xs text-muted-color amount">≈ {{ money(converted(a), base) }}</span>
                                <span v-if="a.gain !== null" class="block text-xs amount" :class="a.gain >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500'">
                                    {{ a.gain >= 0 ? '+' : '' }}{{ money(a.gain, a.currency) }} ({{ a.gainPct?.toLocaleString('es-AR') }}%)
                                </span>
                            </span>
                        </button>
                    </template>
                </Card>
            </section>

            <div v-if="archived.length" class="flex flex-wrap gap-2 items-center">
                <span class="text-sm text-muted-color">Archivados:</span>
                <Button v-for="a in archived" :key="a.id" :label="a.name" severity="secondary" outlined size="small" @click="openEdit(a)" />
            </div>
        </template>
    </div>

    <Dialog :visible="Boolean(dialog)" modal :header="dialog?.id ? dialog.name : 'Agregar al patrimonio'" class="w-full max-w-lg" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (dialog = null)">
        <form v-if="dialog" class="flex flex-col gap-4" @submit.prevent="save">
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="a-type">Tipo</label>
                    <Select inputId="a-type" v-model="dialog.type" :options="ASSET_TYPES" optionLabel="label" optionValue="value" fluid>
                        <template #option="{ option }"><i :class="option.icon" class="mr-2" :style="{ color: option.color }" />{{ option.label }}</template>
                    </Select>
                </div>
                <div class="flex flex-col gap-2">
                    <label id="a-cur-label" for="a-cur">Moneda</label>
                    <SelectButton v-model="curMode" :options="['ARS', 'USD', 'Otra']" :allowEmpty="false" aria-labelledby="a-cur-label" class="cur-pick" />
                    <Select v-if="curMode === 'Otra'" inputId="a-cur" v-model="dialog.currency" :options="[...CURRENCIES.filter((c) => c !== 'ARS' && c !== 'USD'), 'USDT', 'BTC']" editable fluid />
                </div>
            </div>
            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="a-name">Nombre</label>
                    <InputText id="a-name" v-model="dialog.name" required placeholder="Ej: FCI Money Market" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="a-ticker">Ticker</label>
                    <InputText id="a-ticker" v-model="dialog.ticker" placeholder="BTC, AAPL" fluid />
                </div>
            </div>

            <div v-if="byUnits" class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="a-qty">Cantidad / cuotapartes</label>
                    <InputNumber inputId="a-qty" v-model="dialog.quantity" mode="decimal" locale="es-AR" :maxFractionDigits="8" :min="0" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="a-price">Precio unitario</label>
                    <InputNumber inputId="a-price" v-model="dialog.unitPrice" mode="decimal" locale="es-AR" :maxFractionDigits="6" :min="0" fluid />
                </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="a-value">Valor actual</label>
                    <InputNumber v-if="!(byUnits && computedValue !== null)" inputId="a-value" v-model="dialog.value" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                    <InputText v-else id="a-value" :modelValue="money(computedValue, dialog.currency)" disabled fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="a-inv">Lo que pusiste (opcional)</label>
                    <InputNumber inputId="a-inv" v-model="dialog.invested" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="a-date">Valor al día</label>
                    <DatePicker inputId="a-date" v-model="dialog.date" dateFormat="dd/mm/yy" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="a-note">Nota</label>
                    <InputText id="a-note" v-model="dialog.note" placeholder="Broker, banco..." fluid />
                </div>
            </div>

            <div v-if="dialog.valuations?.length" class="flex flex-col gap-1">
                <label class="font-medium">Historial</label>
                <div class="max-h-40 overflow-y-auto border border-surface rounded-md">
                    <div v-for="v in dialog.valuations" :key="v.date" class="flex items-center gap-2 px-3 py-1 text-sm border-b border-surface last:border-b-0">
                        <span class="text-muted-color w-20">{{ shortDate(v.date) }}</span>
                        <span class="flex-1 amount">{{ money(v.value, dialog.currency) }}</span>
                        <Button v-if="dialog.valuations.length > 1" icon="pi pi-times" text rounded size="small" severity="secondary" aria-label="Borrar valor" @click="removeValuation(v)" />
                    </div>
                </div>
            </div>

            <div class="flex gap-2 justify-end flex-wrap">
                <template v-if="dialog.id">
                    <Button label="Borrar" icon="pi pi-trash" severity="danger" text @click="remove" />
                    <Button :label="dialog.archived ? 'Reactivar' : 'Archivar'" severity="secondary" text class="mr-auto" @click="toggleArchive" />
                </template>
                <Button label="Cancelar" severity="secondary" outlined @click="dialog = null" />
                <Button type="submit" :label="dialog.id ? 'Actualizar valor' : 'Guardar'" icon="pi pi-check" />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.cur-pick {
    display: flex;
    width: 100%;
}
.cur-pick :deep(.p-togglebutton) {
    flex: 1;
}
.view-cur :deep(.p-togglebutton) {
    padding-inline: 0.75rem;
}
</style>
