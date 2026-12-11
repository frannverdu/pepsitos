<script setup>
import { apiService } from '@/service/api';
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, pushSupported, resubscribe } from '@/service/push';
import { useToast } from 'primevue/usetoast';
import { onMounted, ref } from 'vue';

const toast = useToast();
const status = ref(null);
const here = ref(false);
const busy = ref(false);
const supported = pushSupported();
const needsInstall = isIos() && !isStandalone();

async function load() {
    status.value = await apiService.getPushStatus();
    here.value = Boolean(await currentSubscription().catch(() => null));
}
onMounted(load);

// Prueba: si el servidor dice que la suscripción de este dispositivo era vieja,
// se rehace sola y se vuelve a probar.
async function sendTest() {
    try {
        await apiService.pushTest();
    } catch (err) {
        if (err.status !== 409 || !here.value) throw err;
        await resubscribe(status.value.publicKey);
        await apiService.pushTest();
    }
    return apiService.getPushStatus();
}

async function run(fn, ok) {
    busy.value = true;
    try {
        status.value = await fn();
        here.value = Boolean(await currentSubscription().catch(() => null));
        if (ok) toast.add({ severity: 'success', summary: ok, life: 2500 });
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 6000 });
        await load().catch(() => {});
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <div class="flex flex-col gap-4 max-w-xl">
        <p class="text-muted-color m-0">
            Todos los días a la mañana te avisamos si vence el resumen de una tarjeta en los próximos días o si hay un gasto fijo para cargar.
            Los mismos avisos aparecen en la campanita de arriba.
        </p>
        <template v-if="status">
            <Message v-if="!status.enabled" severity="warn" :closable="false">
                Las notificaciones no están configuradas en el servidor. Hay que generar las claves con <code>npm run vapid</code> y ponerlas en
                <code>VAPID_PUBLIC_KEY</code> y <code>VAPID_PRIVATE_KEY</code>.
            </Message>
            <Message v-else-if="!supported" severity="warn" :closable="false">Este navegador no soporta notificaciones.</Message>
            <Message v-else-if="needsInstall" severity="info" :closable="false">
                En iPhone primero agregá la app a la pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ahí.
            </Message>
            <template v-else>
                <div class="flex items-center gap-3 p-3 border border-surface rounded-lg">
                    <i class="pi text-2xl" :class="here ? 'pi-bell text-primary' : 'pi-bell-slash text-muted-color'" />
                    <div class="flex-1">
                        <div class="font-medium">{{ here ? 'Activadas en este dispositivo' : 'Desactivadas en este dispositivo' }}</div>
                        <div class="text-sm text-muted-color">{{ status.subscriptions }} dispositivo(s) con avisos</div>
                    </div>
                    <Button v-if="!here" label="Activar" icon="pi pi-bell" :loading="busy" @click="run(() => enablePush(status.publicKey), 'Notificaciones activadas')" />
                    <Button v-else label="Desactivar" severity="secondary" outlined :loading="busy" @click="run(disablePush, 'Notificaciones desactivadas')" />
                </div>
                <Button v-if="status.subscriptions" label="Mandar una de prueba" icon="pi pi-send" severity="secondary" text class="self-start" :disabled="busy" @click="run(sendTest, 'Enviada')" />
            </template>
        </template>
        <Skeleton v-else height="4rem" />
    </div>
</template>
