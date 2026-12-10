<script setup>
import WalletArt from '@/components/art/WalletArt.vue';

// Marco de las pantallas de entrar y crear cuenta: panel de la marca a la izquierda
// (arriba en el celular) y el formulario.
defineProps({ title: String, subtitle: String });

const FEATURES = [
    { icon: 'pi pi-credit-card', text: 'Tarjetas con cuotas y resúmenes' },
    { icon: 'pi pi-dollar', text: 'Pesos y dólares, todo junto' },
    { icon: 'pi pi-bell', text: 'Presupuestos que te avisan' }
];
</script>

<template>
    <div class="min-h-screen grid grid-rows-[auto_1fr] lg:grid-rows-1 lg:grid-cols-2">
        <section class="hero relative overflow-hidden text-white flex flex-col p-6 pt-[max(1.5rem,env(safe-area-inset-top))] lg:p-12">
            <div class="flex items-center gap-3">
                <img src="/icon.svg" alt="" width="44" height="44" class="rounded-2xl ring-2 ring-white/40" />
                <span class="text-2xl font-extrabold tracking-tight">Pepsitos</span>
            </div>

            <!-- Celular: frase y dibujito chico -->
            <div class="lg:hidden flex items-end justify-between gap-2 mt-4 mb-10">
                <p class="text-3xl font-extrabold tracking-tight leading-tight m-0">Tu plata,<br />clarita.</p>
                <WalletArt class="w-36 -mb-4 shrink-0 float" />
            </div>

            <!-- Compu -->
            <div class="hidden lg:flex flex-col justify-center flex-1 gap-8 max-w-lg">
                <WalletArt class="w-full max-w-md float" />
                <div>
                    <h2 class="text-5xl font-extrabold leading-[1.05] tracking-tight m-0">Tu plata,<br />clarita.</h2>
                    <ul class="list-none p-0 m-0 mt-6 flex flex-col gap-3">
                        <li v-for="f in FEATURES" :key="f.text" class="flex items-center gap-3 text-lg">
                            <span class="feature-icon"><i :class="f.icon" /></span>
                            {{ f.text }}
                        </li>
                    </ul>
                </div>
            </div>
        </section>

        <section class="flex items-start lg:items-center justify-center p-4 sm:p-8 -mt-8 lg:mt-0">
            <div class="form-card w-full max-w-md fade-up">
                <h1 class="text-2xl font-bold tracking-tight m-0">{{ title }}</h1>
                <p v-if="subtitle" class="text-muted-color mt-1 mb-6">{{ subtitle }}</p>
                <slot />
            </div>
        </section>
    </div>
</template>

<style scoped>
.hero {
    background: #7c3aed;
}
.feature-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 0.75rem;
    background: #fbbf24;
    color: #4c1d95;
}
.form-card {
    background: var(--p-surface-0);
    border-radius: 1.5rem;
    padding: 1.75rem 1.5rem;
    box-shadow: 0 20px 50px -20px rgb(30 20 60 / 0.25);
    border: 1px solid color-mix(in srgb, var(--p-surface-200) 70%, transparent);
}
.app-dark .form-card {
    background: var(--p-surface-900);
    border-color: var(--p-surface-700);
}
@media (min-width: 64rem) {
    .form-card {
        background: transparent;
        box-shadow: none;
        border: 0;
        padding: 0;
    }
    .app-dark .form-card {
        background: transparent;
    }
}
</style>
