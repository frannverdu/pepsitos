<script setup>
import CategoriesTab from './CategoriesTab.vue';
import NotificationsTab from './NotificationsTab.vue';
import ShortcutTab from './ShortcutTab.vue';
import UsersTab from './UsersTab.vue';
import { useGuide } from '@/service/guide';
import { usePrefs } from '@/service/prefs';
import { useRates } from '@/service/rates';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { signOut } from '@/service/session';
import { useCatalog } from '@/service/catalog';
import { CURRENCIES, shortDate, toDateStr } from '@/utils/format';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const prefs = usePrefs();
const guide = useGuide();
function showGuide() {
    Object.assign(guide, { hidden: false, forced: true, skipped: [] });
    router.push('/');
}
const toast = useToast();
const { user, setUser, setAuth } = useAuthStore();
const { reload } = useCatalog();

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
        useRates().invalidate();
        rateForm.value.rate = null;
        await loadRates();
        await reload();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
async function deleteRate(r) {
    await apiService.deleteRate(r.id);
    useRates().invalidate();
    await loadRates();
    await reload();
}

// Contraseña
const pass = ref({ current: '', password: '', repeat: '' });
async function changePassword() {
    if (pass.value.password !== pass.value.repeat) return toast.add({ severity: 'warn', summary: 'Las contraseñas nuevas no coinciden', life: 3000 });
    try {
        // Las sesiones de los otros dispositivos se cierran; esta sigue con el token nuevo.
        const { token, user: u } = await apiService.changePassword(pass.value.current, pass.value.password);
        setAuth(token, u);
        pass.value = { current: '', password: '', repeat: '' };
        toast.add({ severity: 'success', summary: 'Contraseña cambiada', detail: 'Se cerró la sesión en los otros dispositivos.', life: 3500 });
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}

// Borrar la cuenta
const deleting = ref(null);
async function deleteAccount() {
    deleting.value.error = null;
    deleting.value.loading = true;
    try {
        await apiService.deleteMe(deleting.value.password);
        await signOut({ server: false });
    } catch (err) {
        deleting.value.error = err.message;
        deleting.value.loading = false;
    }
}

onMounted(loadRates);
watch(baseCurrency, (v, old) => old && v !== old && saveBase(v));
</script>

<template>
    <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
        <template #content>
            <Tabs v-model:value="tab" scrollable>
                <TabList>
                    <Tab value="general"><i class="pi pi-sliders-h mr-2" />General</Tab>
                    <Tab value="categories"><i class="pi pi-tags mr-2" />Categorías</Tab>
                    <Tab value="rates"><i class="pi pi-dollar mr-2" />Cotizaciones</Tab>
                    <Tab value="notifications"><i class="pi pi-bell mr-2" />Avisos</Tab>
                    <Tab value="shortcut"><i class="pi pi-bolt mr-2" />Acceso rápido</Tab>
                    <Tab v-if="user?.isAdmin" value="users"><i class="pi pi-users mr-2" />Usuarios</Tab>
                </TabList>
                <TabPanels>
                    <TabPanel value="general">
                        <div class="flex flex-col gap-6 max-w-md">
                            <div class="flex flex-col gap-2">
                                <label for="base">Moneda principal</label>
                                <Select inputId="base" v-model="baseCurrency" :options="CURRENCIES" fluid />
                                <small class="text-muted-color">Los totales del resumen se muestran en esta moneda.</small>
                            </div>
                            <div class="flex items-start gap-3">
                                <ToggleSwitch v-model="prefs.keypad" inputId="pref-keypad" />
                                <label for="pref-keypad" class="flex flex-col gap-0.5 cursor-pointer">
                                    <span>Teclado de la app en la carga rápida</span>
                                    <small class="text-muted-color">Números grandes y + / − para sumar varios montos. Apagado, se usa el teclado del celular.</small>
                                </label>
                            </div>
                            <div class="flex flex-col gap-2">
                                <label>Guía de inicio</label>
                                <Button label="Mostrar la guía en el resumen" icon="pi pi-map" severity="secondary" outlined class="self-start" @click="showGuide" />
                            </div>
                            <div class="flex flex-col gap-2">
                                <label>Exportar</label>
                                <Button label="Descargar movimientos (CSV)" icon="pi pi-download" severity="secondary" outlined class="self-start" @click="exportCsv" />
                            </div>
                            <form class="flex flex-col gap-3" @submit.prevent="changePassword">
                                <label class="font-medium">Cambiar contraseña</label>
                                <Password v-model="pass.current" placeholder="Contraseña actual" :feedback="false" toggleMask required fluid />
                                <Password v-model="pass.password" placeholder="Contraseña nueva" :feedback="false" toggleMask required fluid />
                                <Password v-model="pass.repeat" placeholder="Repetir la nueva" :feedback="false" toggleMask required fluid />
                                <Button type="submit" label="Cambiar" icon="pi pi-key" severity="secondary" class="self-start" />
                                <small class="text-muted-color">Al cambiarla se cierra la sesión en los otros dispositivos.</small>
                            </form>
                            <div class="flex flex-col gap-2 border-t border-surface pt-4">
                                <label class="font-medium">Borrar mi cuenta</label>
                                <small v-if="user?.isAdmin" class="text-muted-color">Sos administrador: para borrar tu cuenta primero dale el rol a otro usuario.</small>
                                <template v-else>
                                    <small class="text-muted-color">Se borran tus cuentas, tarjetas, movimientos y todo lo demás. No se puede deshacer: si querés, descargá antes el CSV.</small>
                                    <Button label="Borrar mi cuenta" icon="pi pi-trash" severity="danger" outlined class="self-start" @click="deleting = { password: '', error: null, loading: false }" />
                                </template>
                            </div>
                        </div>
                    </TabPanel>

                    <TabPanel value="categories">
                        <CategoriesTab />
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
                    <TabPanel value="notifications">
                        <NotificationsTab />
                    </TabPanel>
                    <TabPanel value="shortcut">
                        <ShortcutTab />
                    </TabPanel>
                    <TabPanel v-if="user?.isAdmin" value="users">
                        <UsersTab />
                    </TabPanel>
                </TabPanels>
            </Tabs>
        </template>
    </Card>

    <Dialog :visible="Boolean(deleting)" modal header="Borrar mi cuenta" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (deleting = null)">
        <form v-if="deleting" class="flex flex-col gap-4" @submit.prevent="deleteAccount">
            <p class="m-0">Se van a borrar <b>todos tus datos</b> y no se pueden recuperar. Para confirmar, escribí tu contraseña.</p>
            <Password v-model="deleting.password" inputId="del-pass" :feedback="false" toggleMask fluid placeholder="Contraseña" autocomplete="current-password" required />
            <Message v-if="deleting.error" severity="error" size="small">{{ deleting.error }}</Message>
            <div class="flex gap-2 justify-end">
                <Button label="Cancelar" severity="secondary" outlined @click="deleting = null" />
                <Button type="submit" label="Borrar todo" severity="danger" :loading="deleting.loading" />
            </div>
        </form>
    </Dialog>
</template>
