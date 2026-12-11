<script setup>
import Spot from '@/components/art/Spot.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { useDarkMode } from '@/layout/useDarkMode';
import { ASSET_TYPES, assetType, CURRENCIES, money, monthName, shortDate, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';

// Patrimonio (beta): inversiones y bienes con su valor a lo largo del tiempo.
const toast = useToast();
const confirm = useConfirm();
const { user } = useAuthStore();
const { dark } = useDarkMode();
const { catalog } = useCatalog();

const assets = ref([]);
const overview = ref(null);
const loading = ref(true);
async function load() {
    loading.value = true;
    try {
        [assets.value, overview.value] = await Promise.all([apiService.getAssets(), apiService.getAssetsOverview()]);
    } finally {
        loading.value = false;
    }
}
onMounted(load);

const base = computed(() => overview.value?.baseCurrency ?? 'ARS');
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

// Seguro de vehículos e inmuebles.
const INSURABLE = ['vehicle', 'real_estate'];
const COMPANIES = ['La Caja', 'Sancor', 'Federación Patronal', 'Mercantil Andina', 'Rivadavia', 'San Cristóbal', 'Allianz', 'Zurich', 'Mapfre', 'La Segunda', 'Provincia Seguros', 'Rus', 'Integrity', 'Mercado Pago'];
const COVERAGES = {
    vehicle: ['Responsabilidad civil', 'Terceros completo', 'Terceros completo con granizo', 'Todo riesgo con franquicia', 'Todo riesgo'],
    real_estate: ['Incendio', 'Robo e incendio', 'Integral de hogar']
};
const nextMonth = () => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d;
};
const fromStr = (s) => (s ? new Date(`${s}T12:00:00`) : null);
// Con qué se paga la cuota: cuentas en la moneda de la cuota, o tarjetas.
const sourcesFor = (currency) => [
    ...catalog.accounts.filter((a) => !a.archived && a.currency === currency).map((a) => ({ value: `acc:${a.id}`, label: a.name, icon: 'pi pi-wallet' })),
    ...catalog.cards.filter((c) => !c.archived).map((c) => ({ value: `card:${c.id}`, label: c.name, icon: 'pi pi-credit-card' }))
];
const sources = computed(() => (dialog.value ? sourcesFor(dialog.value.ins.currency) : []));
function insuranceForm(i, assetCurrency) {
    const r = i?.recurring;
    return {
        on: Boolean(i),
        company: i?.company ?? '',
        coverage: i?.coverage ?? '',
        policy: i?.policy ?? '',
        amount: i?.amount ?? null,
        currency: i?.currency ?? user.value?.baseCurrency ?? assetCurrency ?? 'ARS',
        insuredValue: i?.insuredValue ?? null,
        expiry: fromStr(i?.expiry),
        recurring: Boolean(r),
        hadRecurring: Boolean(r),
        source: r ? (r.cardId ? `card:${r.cardId}` : `acc:${r.accountId}`) : null,
        nextDate: fromStr(r?.nextDate) ?? nextMonth(),
        gapPct: i?.gapPct ?? null
    };
}

// Alta y edición. Con cantidad y precio el valor se calcula solo.
const dialog = ref(null);
function openNew() {
    const currency = user.value?.baseCurrency ?? 'ARS';
    dialog.value = { name: '', type: 'fci', currency, quantity: null, unitPrice: null, value: null, invested: null, ticker: '', note: '', date: new Date(), ins: insuranceForm(null, currency) };
}
async function openEdit(a) {
    const full = await apiService.getAsset(a.id);
    dialog.value = { ...full, date: new Date(), ins: insuranceForm(full.insurance, full.currency) };
}
const insurable = computed(() => INSURABLE.includes(dialog.value?.type));
// Si cambia la moneda de la cuota y la cuenta elegida ya no sirve, se elige otra.
watch(
    () => dialog.value && [dialog.value.ins.currency, dialog.value.ins.recurring],
    () => {
        const i = dialog.value?.ins;
        if (i && !sources.value.some((x) => x.value === i.source)) i.source = sources.value[0]?.value ?? null;
    }
);
const expiryInfo = (i) => {
    if (!i?.expiry) return null;
    const days = Math.round((new Date(`${i.expiry}T12:00:00`) - new Date()) / 86400000);
    return { days, text: days < 0 ? 'vencida' : days === 0 ? 'vence hoy' : `vence ${shortDate(i.expiry)}`, tone: days < 0 ? 'danger' : days <= 20 ? 'warn' : 'ok' };
};
function insuranceBody(d) {
    const i = d.ins;
    if (!insurable.value || !i.on) {
        const had = Boolean(d.insurance);
        return had
            ? { insuranceCompany: null, insuranceCoverage: null, insurancePolicy: null, insuranceAmount: null, insuranceCurrency: null, insuredValue: null, insuranceExpiry: null, insuranceRecurring: null }
            : {};
    }
    const body = {
        insuranceCompany: i.company || null,
        insuranceCoverage: i.coverage || null,
        insurancePolicy: i.policy || null,
        insuranceAmount: i.amount ?? null,
        insuranceCurrency: i.currency || null,
        insuredValue: i.insuredValue ?? null,
        insuranceExpiry: i.expiry ? toDateStr(i.expiry) : null
    };
    if (i.recurring && i.amount) {
        const [kind, id] = (i.source ?? '').split(':');
        body.insuranceRecurring = { accountId: kind === 'acc' ? id : null, cardId: kind === 'card' ? id : null, nextDate: toDateStr(i.nextDate ?? nextMonth()) };
    } else if (i.hadRecurring) {
        body.insuranceRecurring = null;
    }
    return body;
}
const byUnits = computed(() => ['fci', 'crypto', 'stock', 'bond'].includes(dialog.value?.type));
const computedValue = computed(() => {
    const d = dialog.value;
    return d && d.quantity != null && d.unitPrice != null ? Math.round(d.quantity * d.unitPrice * 100) / 100 : null;
});
async function save() {
    const d = dialog.value;
    const body = { name: d.name, type: d.type, currency: d.currency, invested: d.invested ?? null, ticker: d.ticker, note: d.note, date: toDateStr(d.date), ...insuranceBody(d) };
    if (d.ins.on && insurable.value && d.ins.recurring && !d.ins.amount) return toast.add({ severity: 'warn', summary: 'Cargá la cuota del seguro para el gasto fijo', life: 3000 });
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
            <div class="page-actions"><Button label="Agregar" icon="pi pi-plus" @click="openNew" /></div>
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
                Falta la cotización de {{ overview.missingRates.join(', ') }}: esos valores no se suman.
                <router-link to="/ajustes?tab=rates" class="font-semibold">Cargar cotización</router-link>
            </Message>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 stagger">
                <Card>
                    <template #content>
                        <div class="text-muted-color text-sm">Total</div>
                        <div class="text-2xl font-semibold amount mt-1">{{ money(overview.total, base) }}</div>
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
                                <span v-if="a.insurance" class="ins-line" :class="expiryInfo(a.insurance)?.tone">
                                    <i class="pi pi-shield" />
                                    <span class="truncate">{{ [a.insurance.company, a.insurance.amount ? `${money(a.insurance.amount, a.insurance.currency).replace(/,00$/, '')}/mes` : null, expiryInfo(a.insurance)?.text].filter(Boolean).join(' · ') }}</span>
                                </span>
                                <span v-else-if="INSURABLE.includes(a.type)" class="ins-line none"><i class="pi pi-shield" />Sin seguro cargado</span>
                                <span class="block text-xs text-muted-color truncate">
                                    <template v-if="a.quantity != null">{{ a.quantity.toLocaleString('es-AR', { maximumFractionDigits: 8 }) }} × {{ money(a.unitPrice, a.currency) }} · </template>actualizado {{ shortDate(a.updatedAt.slice(0, 10)) }}
                                </span>
                            </span>
                            <span class="text-right shrink-0">
                                <span class="block amount font-semibold">{{ money(a.value, a.currency) }}</span>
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
                    <label for="a-cur">Moneda</label>
                    <Select inputId="a-cur" v-model="dialog.currency" :options="[...CURRENCIES, 'USDT', 'BTC']" editable fluid />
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

            <section v-if="insurable" class="ins-box">
                <label class="flex items-center gap-3 cursor-pointer">
                    <i class="pi pi-shield text-primary" />
                    <span class="flex-1 font-medium">Seguro</span>
                    <ToggleSwitch v-model="dialog.ins.on" inputId="a-ins" aria-label="Tiene seguro" />
                </label>
                <Transition name="fade">
                    <div v-if="dialog.ins.on" class="flex flex-col gap-3">
                        <div class="grid grid-cols-2 gap-3">
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-company">Aseguradora</label>
                                <Select inputId="a-ins-company" v-model="dialog.ins.company" :options="COMPANIES" editable placeholder="Ej: La Caja" fluid />
                            </div>
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-coverage">Cobertura</label>
                                <Select inputId="a-ins-coverage" v-model="dialog.ins.coverage" :options="COVERAGES[dialog.type]" editable placeholder="Elegí o escribí" fluid />
                            </div>
                        </div>
                        <div class="grid grid-cols-3 gap-3">
                            <div class="col-span-2 flex flex-col gap-2">
                                <label for="a-ins-amount">Cuota mensual</label>
                                <InputNumber inputId="a-ins-amount" v-model="dialog.ins.amount" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                            </div>
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-cur">Moneda</label>
                                <Select inputId="a-ins-cur" v-model="dialog.ins.currency" :options="CURRENCIES" fluid />
                            </div>
                        </div>
                        <div class="grid grid-cols-2 gap-3">
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-insured">Suma asegurada</label>
                                <InputNumber inputId="a-ins-insured" v-model="dialog.ins.insuredValue" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                            </div>
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-expiry">Vence la póliza</label>
                                <DatePicker inputId="a-ins-expiry" v-model="dialog.ins.expiry" dateFormat="dd/mm/yy" showButtonBar fluid />
                            </div>
                        </div>
                        <div class="flex flex-col gap-2">
                            <label for="a-ins-policy">N° de póliza (opcional)</label>
                            <InputText id="a-ins-policy" v-model="dialog.ins.policy" placeholder="Para tenerlo a mano en un choque" fluid />
                        </div>
                        <Message v-if="dialog.ins.gapPct > 10" severity="warn" size="small" :closable="false">
                            La suma asegurada es {{ Math.round(dialog.ins.gapPct) }}% menor que lo que vale. Ante un robo o destrucción total te pagarían menos: pedí actualizarla.
                        </Message>
                        <label class="flex items-center gap-3 cursor-pointer">
                            <Checkbox v-model="dialog.ins.recurring" binary inputId="a-ins-rec" />
                            <span class="text-sm">Cargar la cuota todos los meses como gasto fijo</span>
                        </label>
                        <div v-if="dialog.ins.recurring" class="grid grid-cols-2 gap-3">
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-source">Se paga con</label>
                                <Select inputId="a-ins-source" v-model="dialog.ins.source" :options="sources" optionLabel="label" optionValue="value" placeholder="Cuenta o tarjeta" fluid>
                                    <template #option="{ option }"><i :class="option.icon" class="mr-2 text-muted-color" />{{ option.label }}</template>
                                </Select>
                            </div>
                            <div class="flex flex-col gap-2">
                                <label for="a-ins-next">Próximo pago</label>
                                <DatePicker inputId="a-ins-next" v-model="dialog.ins.nextDate" dateFormat="dd/mm/yy" fluid />
                            </div>
                        </div>
                    </div>
                </Transition>
            </section>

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
.ins-box {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    padding: 0.9rem;
    border: 1px solid var(--p-content-border-color);
    border-radius: 1rem;
    background: color-mix(in srgb, var(--p-primary-color) 4%, transparent);
}
.ins-line {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.75rem;
    margin: 0.1rem 0;
    color: var(--p-text-muted-color);
    min-width: 0;
}
.ins-line .pi {
    font-size: 0.7rem;
    color: #7c3aed;
}
.ins-line.warn,
.ins-line.warn .pi {
    color: #b45309;
}
.ins-line.danger,
.ins-line.danger .pi {
    color: #dc2626;
}
.ins-line.none {
    opacity: 0.7;
}
.app-dark .ins-line .pi {
    color: #a78bfa;
}
.app-dark .ins-line.warn,
.app-dark .ins-line.warn .pi {
    color: #fbbf24;
}
.app-dark .ins-line.danger,
.app-dark .ins-line.danger .pi {
    color: #f87171;
}
</style>
