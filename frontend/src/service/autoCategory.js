import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { computed, ref, watch } from 'vue';

// Categoría automática: mientras se escribe la descripción se busca la categoría
// más probable (lo cargado antes o comercios conocidos) y se pone sola, salvo que
// el usuario ya haya elegido otra a mano. También trae el último precio pagado.
export function useAutoCategory(form, kind, { enabled = () => true } = {}) {
    const { catalog } = useCatalog();
    const guess = ref(null);
    const autoId = ref(null);
    let timer;
    let seq = 0;

    async function run(text) {
        const q = (text ?? '').trim();
        const mine = ++seq;
        if (q.length < 3) {
            guess.value = null;
            return;
        }
        try {
            const r = await apiService.guessCategory(q, kind.value === 'income' ? 'income' : 'expense');
            if (mine !== seq) return;
            guess.value = r;
            const f = form.value;
            const valid = r?.categoryId && catalog.categories.some((c) => c.id === r.categoryId && !c.archived);
            if (valid && (f.categoryId == null || f.categoryId === autoId.value)) {
                f.categoryId = r.categoryId;
                autoId.value = r.categoryId;
            }
        } catch {
            if (mine === seq) guess.value = null;
        }
    }

    watch(
        () => form.value.description,
        (d) => {
            clearTimeout(timer);
            if (!enabled()) return;
            timer = setTimeout(() => run(d), 350);
        }
    );

    function reset() {
        clearTimeout(timer);
        seq++;
        guess.value = null;
        autoId.value = null;
    }

    return {
        guess,
        // La categoría actual la eligió la app (se muestra un aviso chiquito).
        auto: computed(() => autoId.value != null && form.value.categoryId === autoId.value),
        price: computed(() => guess.value?.price ?? null),
        reset
    };
}
