import { apiService } from './api';

// Después de cargar un gasto: si con eso un presupuesto pasó el aviso o el tope,
// se muestra un toast. Busca el presupuesto de la categoría, el de la categoría
// de arriba y el del total.
export async function checkBudget(toast, { kind, categoryId, date }, categories = []) {
    if (kind !== 'expense') return;
    try {
        const { items } = await apiService.getBudgets(date.slice(0, 7));
        const cat = categories.find((c) => c.id === categoryId);
        const ids = [categoryId, cat?.parentId, null];
        const hits = items.filter((b) => ids.includes(b.categoryId) && b.status !== 'ok');
        for (const b of hits) {
            const over = b.status === 'over';
            toast.add({
                severity: over ? 'error' : 'warn',
                summary: b.categoryId ? `Presupuesto de ${b.name}` : 'Presupuesto total del mes',
                detail: over ? `Te pasaste: llevás el ${Math.round(b.pct)}%` : `Ya usaste el ${Math.round(b.pct)}%`,
                life: 5000
            });
        }
    } catch {
        // El aviso es un extra: si falla no se muestra nada.
    }
}
