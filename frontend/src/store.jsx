import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { get } from './api.js';

const Ctx = createContext(null);

// Datos de referencia que usan todas las pantallas. `version` cambia en cada
// recarga para que las pantallas vuelvan a pedir lo suyo.
export function DataProvider({ children }) {
  const [data, setData] = useState({ accounts: [], cards: [], categories: [], settings: {}, loaded: false });
  const [version, setVersion] = useState(0);

  const reload = useCallback(async () => {
    const [accounts, cards, categories, settings] = await Promise.all([
      get('/accounts'), get('/cards'), get('/categories'), get('/settings'),
    ]);
    setData({ accounts, cards, categories, settings, loaded: true });
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => { reload().catch(() => {}); }, [reload]);

  return <Ctx.Provider value={{ ...data, base: data.settings.base_currency ?? 'ARS', version, reload }}>{children}</Ctx.Provider>;
}

export const useData = () => useContext(Ctx);

// Pide un recurso y lo vuelve a pedir cuando cambian las dependencias o los datos.
export function useFetch(path, deps = []) {
  const { version } = useData();
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    if (!path) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    get(path)
      .then((d) => alive && setState({ data: d, error: null, loading: false }))
      .catch((e) => alive && setState({ data: null, error: e.message, loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version, ...deps]);
  return state;
}
