<script setup>
// Marco de las pantallas de entrar y crear cuenta: panel de la marca a la izquierda
// (arriba en el celular) y el formulario.
defineProps({ title: String, subtitle: String });
</script>

<template>
    <div class="min-h-screen grid grid-rows-[auto_1fr] lg:grid-rows-1 lg:grid-cols-2">
        <section class="hero relative overflow-hidden text-white flex flex-col justify-between p-6 pt-[max(1.5rem,env(safe-area-inset-top))] lg:p-12">
            <div class="flex items-center gap-3 relative z-1">
                <img src="/icon.svg" alt="" width="44" height="44" class="rounded-2xl ring-2 ring-white/30" />
                <span class="text-2xl font-extrabold tracking-tight">Pepsitos</span>
            </div>

            <div class="relative z-1 hidden lg:block max-w-md">
                <h2 class="text-5xl font-extrabold leading-[1.05] tracking-tight m-0">Tu plata,<br />clarita.</h2>
                <p class="text-lg text-white/80 mt-4 mb-0">Gastos, tarjetas en cuotas, dólares y presupuestos. Todo en un solo lugar, sin vueltas.</p>
            </div>

            <!-- Tarjetitas de muestra (decorativas) -->
            <div class="relative z-1 hidden lg:flex flex-col gap-3 max-w-sm" aria-hidden="true">
                <div class="glass flex items-center gap-3 p-3 -rotate-2">
                    <span class="dot bg-amber-300/90"><i class="pi pi-shopping-cart text-amber-900" /></span>
                    <span class="flex-1"><b class="block">Súper</b><small class="text-white/70">Hoy · Débito</small></span>
                    <b>$ 18.450</b>
                </div>
                <div class="glass flex items-center gap-3 p-3 rotate-1 ml-10">
                    <span class="dot bg-sky-300/90"><i class="pi pi-credit-card text-sky-900" /></span>
                    <span class="flex-1"><b class="block">Zapatillas</b><small class="text-white/70">Cuota 2 de 6</small></span>
                    <b>$ 24.990</b>
                </div>
                <div class="glass p-3 -rotate-1">
                    <div class="flex justify-between text-sm"><span>Presupuesto de Comida</span><b>72%</b></div>
                    <div class="h-2 rounded-full bg-white/25 mt-2 overflow-hidden"><div class="h-full w-[72%] rounded-full bg-white" /></div>
                </div>
            </div>

            <p class="lg:hidden relative z-1 text-3xl font-extrabold tracking-tight leading-tight mt-8 mb-12">Tu plata,<br />clarita.</p>
            <div class="blob blob-1" />
            <div class="blob blob-2" />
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
    background: var(--brand-gradient);
}
.blob {
    position: absolute;
    border-radius: 999px;
    filter: blur(60px);
    opacity: 0.55;
    pointer-events: none;
}
.blob-1 {
    width: 22rem;
    height: 22rem;
    background: #f472b6;
    right: -6rem;
    top: -6rem;
}
.blob-2 {
    width: 18rem;
    height: 18rem;
    background: #fbbf24;
    left: -5rem;
    bottom: -7rem;
    opacity: 0.35;
}
.glass {
    background: rgb(255 255 255 / 0.14);
    border: 1px solid rgb(255 255 255 / 0.25);
    backdrop-filter: blur(10px);
    border-radius: 1.1rem;
    box-shadow: 0 10px 30px -12px rgb(0 0 0 / 0.35);
}
.dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 0.8rem;
}
.form-card {
    background: var(--p-surface-0);
    border-radius: 1.5rem;
    padding: 1.75rem 1.5rem;
    box-shadow: 0 20px 50px -20px rgb(30 20 60 / 0.25);
    border: 1px solid color-mix(in srgb, var(--p-surface-200) 70%, transparent);
}
:global(.app-dark) .form-card {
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
    :global(.app-dark) .form-card {
        background: transparent;
    }
}
</style>
