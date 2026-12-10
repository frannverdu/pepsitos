<!-- Dibujo plano: billetera con una tarjeta, monedas y destellos. -->
<template>
    <svg viewBox="0 0 360 280" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- sombra -->
        <ellipse cx="170" cy="258" rx="130" ry="10" fill="#000" opacity="0.12" />
        <!-- tarjeta saliendo de la billetera -->
        <g transform="rotate(-10 190 90)">
            <rect x="96" y="40" width="190" height="118" rx="16" fill="#fff" />
            <rect x="96" y="68" width="190" height="22" fill="#ddd6fe" />
            <rect x="116" y="110" width="56" height="10" rx="5" fill="#c4b5fd" />
            <circle cx="252" cy="128" r="12" fill="#fbbf24" />
            <circle cx="236" cy="128" r="12" fill="#f472b6" opacity="0.85" />
        </g>
        <!-- billetera -->
        <rect x="52" y="104" width="236" height="148" rx="26" fill="#4c1d95" />
        <rect x="52" y="104" width="236" height="34" rx="17" fill="#5b21b6" />
        <rect x="214" y="152" width="96" height="58" rx="18" fill="#a78bfa" />
        <circle cx="244" cy="181" r="11" fill="#fbbf24" />
        <!-- monedas -->
        <g>
            <circle cx="318" cy="236" r="26" fill="#fbbf24" />
            <circle cx="318" cy="236" r="18" stroke="#f59e0b" stroke-width="4" />
        </g>
        <g>
            <circle cx="300" cy="62" r="18" fill="#fbbf24" />
            <circle cx="300" cy="62" r="11" stroke="#f59e0b" stroke-width="3.5" />
        </g>
        <!-- destellos -->
        <path class="twinkle" d="M40 46l6 14 14 6-14 6-6 14-6-14-14-6 14-6z" fill="#fff" />
        <path class="twinkle twinkle-late" d="M336 128l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#fff" opacity="0.8" />
        <circle cx="70" cy="86" r="5" fill="#fbbf24" />
    </svg>
</template>
