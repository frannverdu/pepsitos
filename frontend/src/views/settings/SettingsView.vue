<script setup>
import ColorPicker from '@/components/ColorPicker.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { COLORS, CURRENCIES, shortDate, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();
const toast = useToast();
const confirm = useConfirm();
const { user, setUser } = useAuthStore();
const { catalog, reload } = useCatalog();

const tab = ref(route.query.tab ?? 'general');

// General
const baseCurrency = ref(user.value?.baseCurrency ?? 'ARS');
async function saveBase(v) {
    setUser(await apiService.updateMe({ baseCurrency: v }));
    await reload();
    toast.add({ severity: 'success', summary: 'Moneda principal actualizada', life: 2000 });
}
async function exportCsv() {
    try {
        await apiService.downloadCsv();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}

// Cotizaciones
const rates = ref([]);
const rateForm = ref({ currency: 'USD', date: new Date(), rate: null });
const rateCurrencies = computed(() => CURRENCIES.filter((c) => c !== baseCurrency.value));
async function loadRates() {
    rates.value = await apiService.getRates();
}
async function saveRate() {
    if (!rateForm.value.rate) return toast.add({ severity: 'warn', summary: 'Ingresá la cotización', life: 2500 });
    try {
        await apiService.saveRate({ currency: rateForm.value.currency, date: toDateStr(rateForm.value.date), rate: rateForm.value.rate });
        rateForm.value.rate = null;
        await loadRates();
        await reload();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
async function deleteRate(r) {
    await apiService.deleteRate(r.id);
    await loadRates();
    await reload();
}

// Categorías
const catForm = ref({ name: '', kind: 'expense', color: COLORS[0] });
const editingCat = ref(null);
const KINDS = [
    { label: 'Gasto', value: 'expense' },
    { label: 'Ingreso', value: 'income' }
];
async function addCategory() {
    try {
        await apiService.createCategory(catForm.value);
        catForm.value = { name: '', kind: catForm.value.kind, color: COLORS[0] };
        await reload();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
async function saveCategory() {
    const c = editingCat.value;
    await apiService.updateCategory(c.id, { name: c.name, color: c.color });
    editingCat.value = null;
    await reload();
}
async function toggleCategory(c) {
    await apiService.updateCategory(c.id, { archived: !c.archived });
    await reload();
}
function deleteCategory(c) {
    confirm.require({
        header: 'Borrar categoría',
        message: `¿Borrar ${c.name}? Los movimientos quedan sin categoría. Si solo querés ocultarla, archivala.`,
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteCategory(c.id);
            await reload();
        }
    });
}

onMounted(loadRates);
watch(baseCurrency, (v, old) => old && v !== old && saveBase(v));
</script>

<template>
    <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
        <template #content>
            <Tabs v-model:value="tab">
                <TabList>
                    <Tab value="general"><i class="pi pi-sliders-h mr-2" />General</Tab>
                    <Tab value="categories"><i class="pi pi-tags mr-2" />Categorías</Tab>
                    <Tab value="rates"><i class="pi pi-dollar mr-2" />Cotizaciones</Tab>
                </TabList>
                <TabPanels>
                    <TabPanel value="general">
                        <div class="flex flex-col gap-6 max-w-md">
                            <div class="flex flex-col gap-2">
                                <label for="base">Moneda principal</label>
                                <Select inputId="base" v-model="baseCurrency" :options="CURRENCIES" fluid />
                                <small class="text-muted-color">Los totales del resumen se muestran en esta moneda.</small>
                            </div>
                            <div class="flex flex-col gap-2">
                                <label>Exportar</label>
                                <Button label="Descargar movimientos (CSV)" icon="pi pi-download" severity="secondary" outlined class="self-start" @click="exportCsv" />
                            </div>
                        </div>
                    </TabPanel>

                    <TabPanel value="categories">
                        <form class="flex flex-wrap items-end gap-3 mb-4" @submit.prevent="addCategory">
                            <div class="flex flex-col gap-2 grow">
                                <label for="cat-name">Nueva categoría</label>
                                <InputText id="cat-name" v-model="catForm.name" required fluid />
                            </div>
                            <SelectButton v-model="catForm.kind" :options="KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" />
                            <ColorPicker v-model="catForm.color" />
                            <Button type="submit" label="Agregar" icon="pi pi-plus" />
                        </form>
                        <DataTable :value="catalog.categories" dataKey="id" size="small" :rowClass="(c) => (c.archived ? 'opacity-50' : '')" rowGroupMode="subheader" groupRowsBy="kind">
                            <template #groupheader="{ data }">
                                <span class="font-semibold">{{ data.kind === 'expense' ? 'Gastos' : 'Ingresos' }}</span>
                            </template>
                            <Column field="kind" header="" class="hidden" />
                            <Column header="Nombre">
                                <template #body="{ data }">
                                    <span class="flex items-center gap-2"><span class="w-3 h-3 rounded-full" :style="{ background: data.color }" />{{ data.name }}</span>
                                </template>
                            </Column>
                            <Column headerClass="w-36" bodyClass="text-right">
                                <template #body="{ data }">
                                    <Button icon="pi pi-pencil" text rounded severity="secondary" v-tooltip="'Editar'" @click="editingCat = { ...data }" />
                                    <Button :icon="data.archived ? 'pi pi-replay' : 'pi pi-eye-slash'" text rounded severity="secondary" v-tooltip="data.archived ? 'Reactivar' : 'Archivar'" @click="toggleCategory(data)" />
                                    <Button icon="pi pi-trash" text rounded severity="danger" v-tooltip="'Borrar'" @click="deleteCategory(data)" />
                                </template>
                            </Column>
                        </DataTable>
                    </TabPanel>

                    <TabPanel value="rates">
                        <p class="text-muted-color mt-0">
                            Sirven para sumar en {{ baseCurrency }} lo que está en otras monedas. Para cada movimiento se usa la última cotización cargada hasta su fecha.
                        </p>
                        <form class="flex flex-wrap items-end gap-3 mb-4" @submit.prevent="saveRate">
                            <div class="flex flex-col gap-2 w-28">
                                <label for="rate-cur">Moneda</label>
                                <Select inputId="rate-cur" v-model="rateForm.currency" :options="rateCurrencies" fluid />
                            </div>
                            <div class="flex flex-col gap-2 w-40">
                                <label for="rate-date">Fecha</label>
                                <DatePicker inputId="rate-date" v-model="rateForm.date" dateFormat="dd/mm/yy" fluid />
                            </div>
                            <div class="flex flex-col gap-2 w-44">
                                <label for="rate-value">1 {{ rateForm.currency }} = ? {{ baseCurrency }}</label>
                                <InputNumber inputId="rate-value" v-model="rateForm.rate" mode="decimal" locale="es-AR" :maxFractionDigits="4" :min="0" placeholder="Ej: 1200" fluid />
                            </div>
                            <Button type="submit" label="Guardar" icon="pi pi-check" />
                        </form>
                        <DataTable :value="rates" dataKey="id" size="small" paginator :rows="15" :alwaysShowPaginator="false">
                            <template #empty><div class="text-muted-color py-4">Todavía no cargaste cotizaciones.</div></template>
                            <Column header="Fecha"><template #body="{ data }">{{ shortDate(data.date) }}</template></Column>
                            <Column field="currency" header="Moneda" />
                            <Column header="Cotización" headerClass="text-right" bodyClass="text-right amount" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                                <template #body="{ data }">{{ data.rate.toLocaleString('es-AR') }} {{ baseCurrency }}</template>
                            </Column>
                            <Column headerClass="w-12">
                                <template #body="{ data }"><Button icon="pi pi-trash" text rounded severity="danger" aria-label="Borrar" @click="deleteRate(data)" /></template>
                            </Column>
                        </DataTable>
                    </TabPanel>
                </TabPanels>
            </Tabs>
        </template>
    </Card>

    <Dialog :visible="Boolean(editingCat)" modal header="Editar categoría" class="w-full max-w-sm" @update:visible="(v) => !v && (editingCat = null)">
        <form v-if="editingCat" class="flex flex-col gap-4" @submit.prevent="saveCategory">
            <InputText v-model="editingCat.name" required fluid autofocus />
            <ColorPicker v-model="editingCat.color" />
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="editingCat = null" />
                <Button type="submit" label="Guardar" icon="pi pi-check" />
            </div>
        </form>
    </Dialog>
</template>
