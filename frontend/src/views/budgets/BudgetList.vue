<script setup>
import Spot from '@/components/art/Spot.vue';
import CatDot from '@/components/CatDot.vue';
import CategorySelect from '@/components/CategorySelect.vue';
import MonthPicker from '@/components/MonthPicker.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { emojiOf, useCatalog } from '@/service/catalog';
import { useReminders } from '@/service/reminders';
import { categoryLabel, currentMonth, money, monthName } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Presupuestos mensuales por categoría (o para el total de gastos), con lo gastado
// en el mes, cuánto queda por día y a cuánto se llega al ritmo actual.
const route = useRoute();
const router = useRouter();
const { user } = useAuthStore();
const { catalog } = useCatalog();
const { load: loadReminders } = useReminders();
const toast = useToast();
const confirm = useConfirm();

const month = ref(route.query.mes ?? currentMonth());
const data = ref(null);
const error = ref(null);
const suggestions = ref([]);

async function load() {
    error.value = null;
    try {
        const [list, sug] = await Promise.all([apiService.getBudgets(month.value), apiService.getBudgetSuggestions()]);
        data.value = list;
        suggestions.value = sug;
    } catch (err) {
        error.value = err.message;
    }
}
watch([month, () => catalog.version], load, { immediate: true });
watch(month, (m) => router.replace({ query: { mes: m } }));

const base = computed(() => data.value?.baseCurrency ?? user.value?.baseCurrency ?? 'ARS');
const total = computed(() => data.value?.items.find((b) => b.categoryId === null) ?? null);
const byCategory = computed(() => data.value?.items.filter((b) => b.categoryId !== null) ?? []);
const isCurrent = computed(() => month.value === currentMonth());

const COLORS = { ok: '#10b981', warn: '#f59e0b', over: '#ef4444' };
const barColor = (b) => COLORS[b.status];
const label = (b) => (b.categoryId ? categoryLabel(b.name, b.parentName) : b.name);

// Línea de abajo de cada presupuesto.
function hint(b) {
    if (b.remaining < 0) return { text: `Te pasaste ${money(-b.remaining, base.value)}`, cls: 'text-red-500' };
    if (b.perDay !== null && b.daysLeft > 1) return { text: `Quedan ${money(b.remaining, base.value)} · ${money(b.perDay, base.value)} por día`, cls: 'text-muted-color' };
    return { text: `Quedan ${money(b.remaining, base.value)}`, cls: 'text-muted-color' };
}
// Lo que viene del mes anterior en los que acumulan.
function carryText(b) {
    if (!b.rollover || !b.carry) return null;
    return b.carry > 0
        ? { text: `+${money(b.carry, base.value)} que sobró antes`, cls: 'text-green-600 dark:text-green-400' }
        : { text: `−${money(-b.carry, base.value)} por pasarte antes`, cls: 'text-red-500' };
}
// Aviso de que, al ritmo actual, se pasa antes de fin de mes.
const willExceed = (b) => b.status !== 'over' && b.projectedPct !== null && b.projectedPct > 100 && b.spent > 0;

function openMovements(b) {
    router.push({ path: '/movimientos', query: { mes: month.value, categoria: b.categoryId ?? undefined } });
}

// Alta y edición.
const dialog = ref(null);
const saving = ref(false);
const dialogError = ref(null);
function openNew() {
    dialogError.value = null;
    dialog.value = { id: null, isTotal: false, categoryId: null, amount: null, alertPct: 80, rollover: false, wasRollover: false };
}
function openEdit(b) {
    dialogError.value = null;
    dialog.value = { id: b.id, isTotal: b.categoryId === null, categoryId: b.categoryId, amount: b.amount, alertPct: b.alertPct, rollover: b.rollover, wasRollover: b.rollover, carry: b.carry };
}
// El promedio de la categoría elegida, para tener una referencia.
const reference = computed(() => {
    const d = dialog.value;
    if (!d) return null;
    const key = d.isTotal ? null : d.categoryId;
    if (!d.isTotal && !key) return null;
    const existing = data.value?.items.find((b) => b.categoryId === key && b.id === d.id);
    if (existing?.average) return existing.average;
    return suggestions.value.find((s) => s.categoryId === key)?.average ?? null;
});

async function save() {
    const d = dialog.value;
    dialogError.value = null;
    if (!d.isTotal && !d.categoryId) return (dialogError.value = 'Elegí una categoría');
    if (!d.amount) return (dialogError.value = 'Ingresá el monto');
    saving.value = true;
    try {
        const body = { categoryId: d.isTotal ? null : d.categoryId, amount: d.amount, alertPct: d.alertPct, rollover: d.rollover };
        if (d.id) await apiService.updateBudget(d.id, body);
        else await apiService.createBudget(body);
        dialog.value = null;
        await Promise.all([load(), loadReminders()]);
    } catch (err) {
        dialogError.value = err.message;
    } finally {
        saving.value = false;
    }
}

function remove() {
    const d = dialog.value;
    confirm.require({
        header: 'Borrar presupuesto',
        message: '¿Borrar este presupuesto?',
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteBudget(d.id);
            dialog.value = null;
            await Promise.all([load(), loadReminders()]);
        }
    });
}

// Armar varios de una con el promedio de los últimos meses.
const suggesting = ref(null);
function openSuggestions() {
    suggesting.value = suggestions.value.map((s) => ({ ...s, selected: s.categoryId !== null }));
}
const selectedCount = computed(() => suggesting.value?.filter((s) => s.selected && s.amount > 0).length ?? 0);
async function createSuggested() {
    const items = suggesting.value.filter((s) => s.selected && s.amount > 0).map((s) => ({ categoryId: s.categoryId, amount: s.amount }));
    saving.value = true;
    try {
        const { created } = await apiService.createBudgets(items);
        toast.add({ severity: 'success', summary: created === 1 ? 'Presupuesto creado' : `${created} presupuestos creados`, life: 2500 });
        suggesting.value = null;
        await Promise.all([load(), loadReminders()]);
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <MonthPicker v-model="month" />
            <div class="page-actions">
                <Button v-if="suggestions.length && data?.items.length" label="Sugerir" icon="pi pi-sparkles" severity="secondary" outlined @click="openSuggestions" />
                <Button label="Nuevo" icon="pi pi-plus" @click="openNew" />
            </div>
        </div>
        <Message v-if="error" severity="error">{{ error }}</Message>
        <Message v-if="data?.missingRates.length" severity="warn">
            No se pudo obtener la cotización de {{ data.missingRates.join(', ') }}: esos gastos no se suman por ahora.
        </Message>

        <div v-if="!data && !error" class="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton v-for="i in 4" :key="i" height="8rem" /></div>

        <Card v-else-if="data && !data.items.length">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="chart-bar" />
                    <div class="font-semibold">Todavía no tenés presupuestos</div>
                    <p class="text-muted-color m-0 max-w-md">
                        Poné un tope por mes para cada categoría (o para el total) y te avisamos cuando llegues al 80% y si te pasás. Las compras con tarjeta cuentan en el mes en que las hiciste.
                    </p>
                    <div class="flex flex-wrap justify-center gap-2">
                        <Button v-if="suggestions.length" label="Armarlos con mis promedios" icon="pi pi-sparkles" @click="openSuggestions" />
                        <Button label="Crear uno" icon="pi pi-plus" :severity="suggestions.length ? 'secondary' : undefined" :outlined="Boolean(suggestions.length)" @click="openNew" />
                    </div>
                </div>
            </template>
        </Card>

        <template v-else-if="data">
            <!-- Total de gastos -->
            <Card v-if="total">
                <template #content>
                    <div class="flex flex-col gap-2">
                        <div class="flex items-start gap-2">
                            <div class="flex-1">
                                <div class="text-muted-color text-sm">Total de gastos · <span class="capitalize">{{ monthName(month) }}</span></div>
                                <div class="flex items-baseline gap-2 flex-wrap mt-1">
                                    <span class="amount text-2xl font-semibold" :class="{ 'text-red-500': total.status === 'over' }">{{ money(total.spent, base) }}</span>
                                    <span class="amount text-muted-color">de {{ money(total.limit, base) }}</span>
                                </div>
                                <small v-if="carryText(total)" :class="carryText(total).cls">{{ carryText(total).text }}</small>
                            </div>
                            <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Editar" @click="openEdit(total)" />
                        </div>
                        <ProgressBar :value="Math.min(total.pct, 100)" :showValue="false" class="h-3!" :pt="{ value: { style: { background: barColor(total) } } }" />
                        <div class="flex flex-wrap justify-between gap-x-4 text-sm">
                            <span :class="hint(total).cls">{{ hint(total).text }}</span>
                            <span class="text-muted-color">{{ Math.round(total.pct) }}%</span>
                        </div>
                        <small v-if="willExceed(total)" class="text-orange-500"><i class="pi pi-exclamation-triangle text-xs" /> A este ritmo terminás el mes en {{ money(total.projected, base) }} ({{ total.projectedPct }}%)</small>
                    </div>
                </template>
            </Card>

            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 stagger">
                <Card v-for="b in byCategory" :key="b.id" class="cursor-pointer" @click="openMovements(b)">
                    <template #content>
                        <div class="flex flex-col gap-2">
                            <div class="flex items-center gap-2">
                                <CatDot :color="b.color" :emoji="emojiOf(b.categoryId)" size="md" />
                                <span class="font-semibold flex-1 truncate">{{ label(b) }}</span>
                                <i v-if="b.rollover" class="pi pi-replay text-xs text-muted-color" v-tooltip.top="'Acumula de un mes al otro'" aria-label="Acumula" />
                                <Tag v-if="b.status === 'over'" value="Pasado" severity="danger" />
                                <Tag v-else-if="b.status === 'warn'" :value="`${Math.round(b.pct)}%`" severity="warn" />
                                <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" aria-label="Editar" @click.stop="openEdit(b)" />
                            </div>
                            <div class="flex items-baseline justify-between gap-2">
                                <span class="amount text-lg font-semibold" :class="{ 'text-red-500': b.status === 'over' }">{{ money(b.spent, base) }}</span>
                                <span class="amount text-sm text-muted-color">de {{ money(b.limit, base) }}</span>
                            </div>
                            <small v-if="carryText(b)" :class="carryText(b).cls" class="-mt-1">{{ carryText(b).text }}</small>
                            <ProgressBar :value="Math.min(b.pct, 100)" :showValue="false" style="height: 0.6rem" :pt="{ value: { style: { background: barColor(b) } } }" />
                            <div class="flex justify-between gap-2 text-sm">
                                <span :class="hint(b).cls">{{ hint(b).text }}</span>
                            </div>
                            <small v-if="willExceed(b)" class="text-orange-500"><i class="pi pi-exclamation-triangle text-xs" /> A este ritmo: {{ money(b.projected, base) }} ({{ b.projectedPct }}%)</small>
                            <small v-else-if="b.average" class="text-muted-color">Promedio de los meses anteriores: {{ money(b.average, base) }}</small>
                        </div>
                    </template>
                </Card>
            </div>
            <p v-if="!isCurrent" class="text-muted-color text-sm m-0 text-center">Los presupuestos son los mismos todos los meses: acá ves lo gastado en {{ monthName(month) }}.</p>
        </template>
    </div>

    <Dialog :visible="Boolean(dialog)" modal :header="dialog?.id ? 'Editar presupuesto' : 'Nuevo presupuesto'" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (dialog = null)">
        <form v-if="dialog" class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex items-center gap-2">
                <ToggleSwitch v-model="dialog.isTotal" inputId="b-total" />
                <label for="b-total">Para el total de gastos del mes</label>
            </div>
            <div v-if="!dialog.isTotal" class="flex flex-col gap-2">
                <label for="b-cat">Categoría</label>
                <CategorySelect v-model="dialog.categoryId" inputId="b-cat" kind="expense" placeholder="Elegí una categoría" />
                <small class="text-muted-color">Si elegís una categoría de arriba (por ejemplo Comida) cuenta también todo lo de sus subcategorías.</small>
            </div>
            <div class="flex flex-col gap-2">
                <label for="b-amount">Tope por mes ({{ base }})</label>
                <InputNumber inputId="b-amount" v-model="dialog.amount" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                <small v-if="reference" class="text-muted-color">
                    Promedio de los últimos meses: <b class="amount">{{ money(reference, base) }}</b>
                    <Button label="Usar" link size="small" class="p-0! ml-1" @click="dialog.amount = Math.ceil(reference)" />
                </small>
            </div>
            <div class="flex flex-col gap-2">
                <label for="b-alert">Avisar al llegar al</label>
                <InputNumber inputId="b-alert" v-model="dialog.alertPct" suffix="%" :min="10" :max="100" showButtons :step="5" fluid />
            </div>
            <div class="flex flex-col gap-1">
                <div class="flex items-center gap-2">
                    <ToggleSwitch v-model="dialog.rollover" inputId="b-rollover" />
                    <label for="b-rollover">Acumular de un mes al otro</label>
                </div>
                <small class="text-muted-color">Lo que no gastes se suma al mes siguiente; si te pasás, se descuenta.<template v-if="!dialog.wasRollover"> Empieza a contar desde este mes.</template></small>
                <small v-if="dialog.wasRollover && !dialog.rollover && dialog.carry" class="text-orange-500">Al desactivarlo se pierde lo acumulado ({{ money(dialog.carry, base) }}).</small>
            </div>
            <Message v-if="dialogError" severity="error" size="small">{{ dialogError }}</Message>
            <div class="flex gap-2">
                <Button v-if="dialog.id" icon="pi pi-trash" severity="danger" text aria-label="Borrar" @click="remove" />
                <Button label="Cancelar" severity="secondary" outlined class="ml-auto" @click="dialog = null" />
                <Button type="submit" label="Guardar" :loading="saving" />
            </div>
        </form>
    </Dialog>

    <Dialog :visible="Boolean(suggesting)" modal header="Presupuestos sugeridos" class="w-full max-w-lg" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (suggesting = null)">
        <div v-if="suggesting" class="flex flex-col gap-3">
            <p class="m-0 text-muted-color text-sm">Con lo que gastaste en promedio los últimos 3 meses, redondeado. Ajustá los montos y elegí cuáles crear.</p>
            <div v-for="s in suggesting" :key="s.categoryId ?? 'total'" class="flex items-center gap-3">
                <Checkbox v-model="s.selected" binary :inputId="`s-${s.categoryId ?? 'total'}`" />
                <label :for="`s-${s.categoryId ?? 'total'}`" class="flex-1 min-w-0">
                    <span class="flex items-center gap-2 truncate"><span v-if="s.color" class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ background: s.color }" />{{ s.name }}</span>
                    <small class="text-muted-color block">Promedio {{ money(s.average, base) }}</small>
                </label>
                <InputNumber v-model="s.amount" mode="decimal" locale="es-AR" :maxFractionDigits="0" :min="0" class="w-32" inputClass="w-full text-right" :disabled="!s.selected" />
            </div>
            <div class="flex gap-2 justify-end mt-2">
                <Button label="Cancelar" severity="secondary" outlined @click="suggesting = null" />
                <Button :label="selectedCount ? `Crear ${selectedCount}` : 'Crear'" :disabled="!selectedCount" :loading="saving" @click="createSuggested" />
            </div>
        </div>
    </Dialog>
</template>
