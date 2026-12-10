<script setup>
// Dibujitos planos para los estados vacíos. Colores lisos: violeta, amarillo y "papel".
defineProps({ name: { type: String, default: 'list' } });
</script>

<template>
    <svg class="spot" viewBox="0 0 120 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="60" cy="52" r="44" class="bg" />
        <template v-if="name === 'flag'">
            <ellipse cx="60" cy="86" rx="38" ry="9" class="v2" />
            <rect x="46" y="22" width="5" height="64" rx="2.5" class="ink" />
            <path d="M51 24h34l-8 11 8 11H51z" class="v" />
            <circle cx="84" cy="76" r="9" class="a" />
            <circle cx="84" cy="76" r="5" class="a2" />
        </template>
        <template v-else-if="name === 'replay'">
            <rect x="28" y="24" width="64" height="58" rx="10" class="paper" />
            <rect x="28" y="24" width="64" height="16" rx="8" class="v" />
            <rect x="28" y="32" width="64" height="8" class="v" />
            <rect x="40" y="18" width="5" height="12" rx="2.5" class="ink" />
            <rect x="75" y="18" width="5" height="12" rx="2.5" class="ink" />
            <path d="M48 62a12 12 0 1 0 4-9" stroke-width="5" stroke-linecap="round" class="sa" />
            <path d="M50 48v6h6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="sa" />
        </template>
        <template v-else-if="name === 'chart-bar'">
            <rect x="30" y="54" width="14" height="30" rx="4" class="v2" />
            <rect x="53" y="38" width="14" height="46" rx="4" class="v" />
            <rect x="76" y="26" width="14" height="58" rx="4" class="a" />
            <path d="M26 84h68" stroke-width="4" stroke-linecap="round" class="sink" />
        </template>
        <template v-else-if="name === 'building'">
            <path d="M32 50l28-24 28 24" class="v" />
            <rect x="36" y="48" width="48" height="36" rx="4" class="paper" />
            <rect x="54" y="62" width="12" height="22" rx="3" class="v" />
            <circle cx="88" cy="78" r="10" class="a" />
            <circle cx="88" cy="78" r="5.5" class="a2" />
        </template>
        <template v-else-if="name === 'credit-card'">
            <rect x="22" y="30" width="76" height="48" rx="9" class="v" transform="rotate(-8 60 54)" />
            <rect x="32" y="40" width="14" height="10" rx="2.5" class="a" transform="rotate(-8 60 54)" />
            <rect x="32" y="62" width="34" height="5" rx="2.5" class="v2" transform="rotate(-8 60 54)" />
            <circle cx="92" cy="76" r="9" class="a" />
        </template>
        <template v-else-if="name === 'check'">
            <circle cx="60" cy="52" r="26" fill="#22c55e" />
            <path d="M48 52l8 8 16-17" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
            <rect x="22" y="26" width="9" height="5" rx="2.5" class="v" transform="rotate(-30 26 28)" />
            <rect x="88" y="70" width="10" height="5" rx="2.5" class="v" transform="rotate(25 93 72)" />
            <circle cx="30" cy="74" r="4" class="a" />
            <circle cx="92" cy="34" r="3.5" class="v2" />
            <rect x="80" y="14" width="8" height="4" rx="2" class="a2" transform="rotate(40 84 16)" />
            <circle cx="20" cy="50" r="3" class="v2" />
        </template>
        <template v-else-if="name === 'wallet'">
            <rect x="26" y="34" width="68" height="48" rx="10" class="v" />
            <rect x="66" y="48" width="32" height="20" rx="7" class="v2" />
            <circle cx="76" cy="58" r="4" class="a" />
            <circle cx="40" cy="28" r="9" class="a" />
        </template>
        <template v-else>
            <path d="M36 18h48v66l-6-4-6 4-6-4-6 4-6-4-6 4-6-4-6 4z" class="paper" />
            <rect x="44" y="30" width="32" height="5" rx="2.5" class="v" />
            <rect x="44" y="42" width="24" height="5" rx="2.5" class="v2" />
            <rect x="44" y="54" width="28" height="5" rx="2.5" class="v2" />
            <circle cx="84" cy="70" r="11" class="a" />
            <circle cx="84" cy="70" r="6" class="a2" />
        </template>
        <path d="M100 20l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" class="twinkle a" />
    </svg>
</template>

<style scoped>
.spot {
    width: 8.5rem;
    height: auto;
    --s-bg: #ede9fe;
    --s-paper: #ffffff;
    --s-v: #7c3aed;
    --s-v2: #c4b5fd;
    --s-ink: #4c1d95;
}
.app-dark .spot {
    --s-bg: #241a3d;
    --s-paper: #3b2f5c;
    --s-v2: #6d5bb0;
    --s-ink: #c4b5fd;
}
.bg { fill: var(--s-bg); }
.paper { fill: var(--s-paper); }
.v { fill: var(--s-v); }
.v2 { fill: var(--s-v2); }
.ink { fill: var(--s-ink); }
.a { fill: #fbbf24; }
.a2 { fill: #f59e0b; }
.sa { stroke: #f59e0b; }
.sink { stroke: var(--s-ink); }
</style>
