<script setup>
import { isIos } from '@/service/push';
import { useToast } from 'primevue/usetoast';
import { ref } from 'vue';

// Cómo tener un acceso directo a la carga rápida en el celular. Una app web no
// puede tener widgets propios: en Android se usan los accesos directos del ícono
// y en iPhone, un atajo de la app Atajos (que sí se puede poner como widget).
const toast = useToast();
const url = `${window.location.origin}/rapido?tipo=gasto`;
const platform = ref(isIos() ? 'ios' : 'android');
const PLATFORMS = [
    { label: 'Android', value: 'android' },
    { label: 'iPhone', value: 'ios' }
];

async function copy() {
    try {
        await navigator.clipboard.writeText(url);
        toast.add({ severity: 'success', summary: 'Copiado', life: 1500 });
    } catch {
        toast.add({ severity: 'warn', summary: 'No se pudo copiar: copialo a mano', life: 3000 });
    }
}
</script>

<template>
    <div class="flex flex-col gap-4 max-w-xl">
        <p class="m-0 text-muted-color">
            Un acceso directo en la pantalla de inicio que abre la <router-link to="/rapido">carga rápida</router-link>: monto, tus categorías más usadas y el último medio de pago ya elegido.
        </p>
        <div class="flex flex-col gap-2">
            <label for="sc-url" class="font-medium">Dirección de la carga rápida</label>
            <InputGroup>
                <InputText id="sc-url" :modelValue="url" readonly />
                <Button icon="pi pi-copy" severity="secondary" aria-label="Copiar" @click="copy" />
            </InputGroup>
        </div>

        <SelectButton v-model="platform" :options="PLATFORMS" optionLabel="label" optionValue="value" :allowEmpty="false" class="self-start" />

        <ol v-if="platform === 'android'" class="m-0 pl-5 flex flex-col gap-2">
            <li>Instalá la app: en Chrome, menú <b>⋮</b> → <b>Agregar a la pantalla principal</b> (o <b>Instalar app</b>).</li>
            <li>Mantené apretado el ícono de Finanzas: aparecen <b>Nuevo gasto</b>, <b>Nuevo ingreso</b>, <b>Movimientos</b> y <b>Presupuestos</b>.</li>
            <li>Arrastrá <b>Nuevo gasto</b> a la pantalla de inicio: queda como un botón propio que abre la carga rápida.</li>
        </ol>
        <ol v-else class="m-0 pl-5 flex flex-col gap-2">
            <li>Abrí la app <b>Atajos</b> y tocá <b>+</b> para crear uno nuevo.</li>
            <li>Agregá la acción <b>Abrir URL</b> y pegá la dirección de arriba. Ponele de nombre "Nuevo gasto".</li>
            <li>
                Para tenerlo a mano: mantené apretada la pantalla de inicio → <b>+</b> → <b>Atajos</b> y agregá el widget, o en el atajo tocá <b>Compartir</b> →
                <b>Agregar a pantalla de inicio</b>. También se puede asignar al botón de acción o al toque en la parte de atrás del iPhone (Accesibilidad → Tocar → Toque atrás).
            </li>
        </ol>
        <Message v-if="platform === 'ios'" severity="secondary" size="small">
            El atajo abre la página en Safari: la primera vez vas a tener que iniciar sesión ahí (la sesión dura 6 meses).
        </Message>
    </div>
</template>
