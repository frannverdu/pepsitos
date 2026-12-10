<script setup>
import Spot from '@/components/art/Spot.vue';
import ColorPicker from '@/components/ColorPicker.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { COLORS, CURRENCIES, fromDateStr, money, monthName, shortDate, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref } from 'vue';

const toast = useToast();
const confirm = useConfirm();
const { user } = useAuthStore();
const { catalog } = useCatalog();

const goals = ref([]);
const loading = ref(true);
async function load() {
    loading.value = true;
    try {
        goals.value = await apiService.getGoals();
    } finally {
        loading.value = false;
    }
}
onMounted(load);

const visibleGoals = computed(() => goals.value.filter((g) => !g.archived));
const archived = computed(() => goals.value.filter((g) => g.archived));

// Alta y edición.
const dialog = ref(null);
function openNew() {
    dialog.value = { name: '', targetAmount: null, currency: user.value?.baseCurrency ?? 'ARS', targetDate: null, accountId: null, color: COLORS[0] };
}
function openEdit(g) {
    dialog.value = { id: g.id, name: g.name, targetAmount: g.targetAmount, currency: g.currency, targetDate: fromDateStr(g.targetDate), accountId: g.accountId, color: g.color ?? COLORS[0], archived: g.archived };
}
const accountOptions = computed(() => catalog.accounts.filter((a) => !a.archived && a.currency === dialog.value?.currency));
async function save() {
    const d = dialog.value;
    if (!d.targetAmount) return toast.add({ severity: 'warn', summary: 'Poné cuánto querés juntar', life: 2500 });
    const body = { name: d.name, targetAmount: d.targetAmount, currency: d.currency, targetDate: toDateStr(d.targetDate), accountId: d.accountId ?? null, color: d.color };
    try {
        if (d.id) await apiService.updateGoal(d.id, body);
        else await apiService.createGoal(body);
        dialog.value = null;
        await load();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
function remove() {
    const d = dialog.value;
    confirm.require({
        header: 'Borrar meta',
        message: `¿Borrar ${d.name} y sus aportes?`,
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteGoal(d.id);
            dialog.value = null;
            await load();
        }
    });
}
async function toggleArchive() {
    await apiService.updateGoal(dialog.value.id, { archived: !dialog.value.archived });
    dialog.value = null;
    await load();
}

// Aportes y retiros.
const contrib = ref(null);
function openContribution(g, sign = 1) {
    contrib.value = { goal: g, sign, amount: g.perMonth && sign > 0 ? g.perMonth : null, date: new Date(), note: '' };
}
async function saveContribution() {
    const c = contrib.value;
    if (!c.amount) return;
    try {
        await apiService.addContribution(c.goal.id, { amount: c.sign * c.amount, date: toDateStr(c.date), note: c.note });
        contrib.value = null;
        await load();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
async function removeContribution(g, c) {
    await apiService.deleteContribution(g.id, c.id);
    await load();
}
const expanded = ref(null);
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="flex items-center">
            <p class="text-muted-color m-0 flex-1 hidden sm:block">Juntá plata para algo: un viaje, el auto, un fondo de emergencia.</p>
            <Button label="Nueva meta" icon="pi pi-plus" class="ml-auto" @click="openNew" />
        </div>

        <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton v-for="i in 2" :key="i" height="10rem" /></div>

        <Card v-else-if="!goals.length">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="flag" />
                    <div class="font-semibold">Todavía no tenés metas</div>
                    <p class="text-muted-color m-0 max-w-md">Poné cuánto querés juntar y para cuándo, y te decimos cuánto separar por mes. Podés ir sumando aportes o atarla a una cuenta (por ejemplo, una caja de ahorro en dólares).</p>
                </div>
            </template>
        </Card>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4 stagger">
            <Card v-for="g in visibleGoals" :key="g.id" class="overflow-hidden">
                <template #content>
                    <div class="flex flex-col gap-3">
                        <div class="flex items-start gap-3">
                            <span class="flex items-center justify-center w-10 h-10 rounded-full shrink-0 text-white" :style="{ background: g.color || 'var(--p-primary-color)' }">
                                <i :class="g.done ? 'pi pi-check' : 'pi pi-flag'" />
                            </span>
                            <div class="flex-1 min-w-0">
                                <div class="font-semibold text-lg truncate">{{ g.name }}</div>
                                <div class="text-sm text-muted-color">
                                    {{ [g.targetDate ? `Para ${monthName(g.targetDate.slice(0, 7))}` : null, g.accountName ? `sigue el saldo de ${g.accountName}` : null].filter(Boolean).join(' · ') }}
                                </div>
                            </div>
                            <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Editar meta" @click="openEdit(g)" />
                        </div>

                        <div>
                            <div class="flex items-baseline justify-between gap-2 mb-1">
                                <span class="amount text-xl font-semibold">{{ money(g.saved, g.currency) }}</span>
                                <span class="amount text-sm text-muted-color">de {{ money(g.targetAmount, g.currency) }}</span>
                            </div>
                            <ProgressBar :value="g.progress" :showValue="false" class="h-3!" :pt="{ value: { style: { background: g.color || undefined } } }" />
                            <div class="flex justify-between text-sm mt-1">
                                <span class="text-muted-color">{{ g.progress.toLocaleString('es-AR') }}%</span>
                                <span v-if="g.done" class="text-green-600 dark:text-green-400 font-medium">¡Meta cumplida!</span>
                                <span v-else-if="g.late" class="text-red-500">Pasó la fecha: faltan {{ money(g.remaining, g.currency) }}</span>
                                <span v-else-if="g.perMonth" class="text-muted-color">Separá <b class="amount">{{ money(g.perMonth, g.currency) }}</b> por mes ({{ g.monthsLeft }} {{ g.monthsLeft === 1 ? 'mes' : 'meses' }})</span>
                                <span v-else class="text-muted-color">Faltan {{ money(g.remaining, g.currency) }}</span>
                            </div>
                        </div>

                        <div v-if="!g.accountId" class="flex flex-wrap gap-2">
                            <Button label="Aportar" icon="pi pi-plus" size="small" @click="openContribution(g, 1)" />
                            <Button label="Retirar" icon="pi pi-minus" size="small" severity="secondary" outlined @click="openContribution(g, -1)" />
                            <Button v-if="g.contributions.length" :label="expanded === g.id ? 'Ocultar aportes' : `Aportes (${g.contributions.length})`" size="small" text severity="secondary" class="ml-auto" @click="expanded = expanded === g.id ? null : g.id" />
                        </div>
                        <div v-if="expanded === g.id" class="flex flex-col text-sm border-t border-surface pt-2">
                            <div v-for="c in g.contributions" :key="c.id" class="flex items-center gap-2 py-1">
                                <span class="text-muted-color w-16">{{ shortDate(c.date) }}</span>
                                <span class="flex-1 truncate">{{ c.note }}</span>
                                <span class="amount" :class="c.amount < 0 ? 'text-red-500' : 'text-green-600 dark:text-green-400'">{{ c.amount > 0 ? '+' : '' }}{{ money(c.amount, g.currency) }}</span>
                                <Button icon="pi pi-times" text rounded size="small" severity="secondary" aria-label="Borrar aporte" @click="removeContribution(g, c)" />
                            </div>
                        </div>
                    </div>
                </template>
            </Card>
        </div>

        <div v-if="archived.length" class="flex flex-col gap-2">
            <h2 class="text-base font-semibold m-0 text-muted-color">Archivadas</h2>
            <div class="flex flex-wrap gap-2">
                <Button v-for="g in archived" :key="g.id" :label="`${g.name} · ${money(g.saved, g.currency)}`" severity="secondary" outlined size="small" @click="openEdit(g)" />
            </div>
        </div>
    </div>

    <Dialog :visible="Boolean(dialog)" modal :header="dialog?.id ? 'Editar meta' : 'Nueva meta'" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (dialog = null)">
        <form v-if="dialog" class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex flex-col gap-2">
                <label for="g-name">Nombre</label>
                <InputText id="g-name" v-model="dialog.name" required placeholder="Ej: Vacaciones en Brasil" fluid autofocus />
            </div>
            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="g-target">Quiero juntar</label>
                    <InputNumber inputId="g-target" v-model="dialog.targetAmount" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="g-cur">Moneda</label>
                    <Select inputId="g-cur" v-model="dialog.currency" :options="CURRENCIES" fluid @change="dialog.accountId = null" />
                </div>
            </div>
            <div class="flex flex-col gap-2">
                <label for="g-date">Para cuándo (opcional)</label>
                <DatePicker inputId="g-date" v-model="dialog.targetDate" view="month" dateFormat="mm/yy" showIcon iconDisplay="input" showButtonBar fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label for="g-acc">Cuenta donde la guardás (opcional)</label>
                <Select inputId="g-acc" v-model="dialog.accountId" :options="accountOptions" optionLabel="name" optionValue="id" :placeholder="accountOptions.length ? 'Ninguna: cargo los aportes a mano' : `No tenés cuentas en ${dialog.currency}`" showClear fluid />
                <small class="text-muted-color">Si elegís una cuenta, el avance es su saldo.</small>
            </div>
            <div class="flex flex-col gap-2">
                <label>Color</label>
                <ColorPicker v-model="dialog.color" />
            </div>
            <div class="flex gap-2 justify-end flex-wrap">
                <template v-if="dialog.id">
                    <Button label="Borrar" icon="pi pi-trash" severity="danger" text @click="remove" />
                    <Button :label="dialog.archived ? 'Reactivar' : 'Archivar'" severity="secondary" text class="mr-auto" @click="toggleArchive" />
                </template>
                <Button label="Cancelar" severity="secondary" outlined @click="dialog = null" />
                <Button type="submit" label="Guardar" icon="pi pi-check" />
            </div>
        </form>
    </Dialog>

    <Dialog :visible="Boolean(contrib)" modal :header="contrib?.sign > 0 ? `Aportar a ${contrib?.goal.name}` : `Retirar de ${contrib?.goal.name}`" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (contrib = null)">
        <form v-if="contrib" class="flex flex-col gap-4" @submit.prevent="saveContribution">
            <div class="flex flex-col gap-2">
                <label for="c-amount">Monto ({{ contrib.goal.currency }})</label>
                <InputNumber inputId="c-amount" v-model="contrib.amount" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid autofocus />
            </div>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="c-date">Fecha</label>
                    <DatePicker inputId="c-date" v-model="contrib.date" dateFormat="dd/mm/yy" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="c-note">Nota</label>
                    <InputText id="c-note" v-model="contrib.note" fluid />
                </div>
            </div>
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="contrib = null" />
                <Button type="submit" :label="contrib.sign > 0 ? 'Aportar' : 'Retirar'" icon="pi pi-check" />
            </div>
        </form>
    </Dialog>
</template>
