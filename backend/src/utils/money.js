// Los montos se guardan como DECIMAL(15,2). Prisma los devuelve como Decimal:
// se pasan a number para la API y las cuentas se hacen en centavos enteros.

const toNumber = (v) => (v === null || v === undefined ? null : Number(v));
const toCents = (v) => Math.round(Number(v ?? 0) * 100);
const fromCents = (c) => Math.round(c) / 100;

// Divide un total en cuotas. El resto de centavos va en la primera.
function splitInstallments(total, n) {
  const cents = toCents(total);
  const base = Math.trunc(cents / n);
  const rest = cents - base * n;
  return Array.from({ length: n }, (_, i) => fromCents(i === 0 ? base + rest : base));
}

module.exports = { toNumber, toCents, fromCents, splitInstallments };
