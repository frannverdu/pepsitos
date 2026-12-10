<script setup>
import AuthShell from '@/components/AuthShell.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { setAuth } = useAuthStore();
const email = ref('');
const password = ref('');
const error = ref(null);
const loading = ref(false);

// Si el registro está abierto (o con código) se muestra el link para crear una cuenta.
const canRegister = ref(false);
onMounted(async () => {
    const config = await apiService.getAuthConfig().catch(() => null);
    canRegister.value = Boolean(config && config.registration !== 'closed');
});

async function submit() {
    error.value = null;
    loading.value = true;
    try {
        const { token, user } = await apiService.login(email.value, password.value);
        setAuth(token, user);
        // Solo rutas internas.
        const back = String(route.query.volver ?? '');
        router.push(back.startsWith('/') && !back.startsWith('//') ? back : '/');
    } catch (err) {
        error.value = err.message;
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <AuthShell title="¡Hola de nuevo!" subtitle="Entrá para ver cómo vienen tus gastos.">
        <form class="flex flex-col gap-4" @submit.prevent="submit">
            <div class="flex flex-col gap-2">
                <label for="email" class="font-medium">Email</label>
                <InputText id="email" v-model="email" type="email" autocomplete="username" required autofocus size="large" />
            </div>
            <div class="flex flex-col gap-2">
                <label for="password" class="font-medium">Contraseña</label>
                <Password inputId="password" v-model="password" :feedback="false" toggleMask fluid autocomplete="current-password" required size="large" />
            </div>
            <Message v-if="error" severity="error" size="small">{{ error }}</Message>
            <Button type="submit" label="Entrar" icon="pi pi-arrow-right" iconPos="right" size="large" class="btn-brand mt-2" :loading="loading" />
        </form>
        <p v-if="canRegister" class="text-center text-muted-color mt-6 mb-0">
            ¿No tenés cuenta? <router-link :to="{ name: 'register', query: route.query }" class="font-bold text-primary no-underline">Creá una</router-link>
        </p>
    </AuthShell>
</template>
