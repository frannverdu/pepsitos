import { useState } from 'react';
import { del, post, put } from '../api.js';
import { CURRENCIES, shortDate, todayStr } from '../format.js';
import { useData, useFetch } from '../store.jsx';
import { Dot, ErrorText, Field } from '../ui.jsx';

function Rates() {
  const { base, reload } = useData();
  const { data: rates } = useFetch('/rates');
  const [f, setF] = useState({ currency: CURRENCIES.find((c) => c !== base), date: todayStr(), rate: '' });
  const [error, setError] = useState(null);

  async function add(e) {
    e.preventDefault();
    setError(null);
    const rate = Number(String(f.rate).replace(/\./g, '').replace(',', '.'));
    try {
      await post('/rates', { ...f, rate });
      setF((s) => ({ ...s, rate: '' }));
      await reload();
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="card">
      <h3>Cotizaciones</h3>
      <p className="muted">Sirven para sumar en {base} lo que está en otras monedas. Se usa la última cotización cargada a la fecha de cada movimiento.</p>
      <form className="row" onSubmit={add}>
        <Field label="Moneda">
          <select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
            {CURRENCIES.filter((c) => c !== base).map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Fecha"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label={`1 ${f.currency} = ? ${base}`}>
          <input inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} placeholder="Ej: 1200" required />
        </Field>
        <button className="btn primary align-end">Agregar</button>
      </form>
      <ErrorText error={error} />
      <ul className="list">
        {(rates ?? []).slice(0, 20).map((r) => (
          <li key={`${r.currency}-${r.date}`} className="list-row static">
            <span>{shortDate(r.date)} · 1 {r.currency}</span>
            <span className="right">
              <span className="amount">{r.rate.toLocaleString('es-AR')} {base}</span>
              <button className="icon-btn" aria-label="Borrar cotización"
                onClick={async () => { await del(`/rates/${r.currency}/${r.date}`); await reload(); }}>🗑</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Categories() {
  const { categories, reload } = useData();
  const [name, setName] = useState('');
  const [kind, setKind] = useState('expense');

  async function add(e) {
    e.preventDefault();
    await post('/categories', { name, kind, color: `hsl(${Math.floor(Math.random() * 360)} 65% 50%)` });
    setName('');
    await reload();
  }
  async function rename(c) {
    const n = window.prompt('Nuevo nombre', c.name);
    if (n && n !== c.name) { await put(`/categories/${c.id}`, { name: n }); await reload(); }
  }
  async function toggle(c) {
    await put(`/categories/${c.id}`, { archived: !c.archived });
    await reload();
  }

  return (
    <div className="card">
      <h3>Categorías</h3>
      <form className="row" onSubmit={add}>
        <Field label="Nueva categoría"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Tipo">
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="expense">Gasto</option>
            <option value="income">Ingreso</option>
          </select>
        </Field>
        <button className="btn primary align-end">Agregar</button>
      </form>
      {['expense', 'income'].map((k) => (
        <div key={k}>
          <h4>{k === 'expense' ? 'Gastos' : 'Ingresos'}</h4>
          <ul className="chips">
            {categories.filter((c) => c.kind === k).map((c) => (
              <li key={c.id} className={c.archived ? 'archived' : ''}>
                <button className="chip" onClick={() => rename(c)} title="Renombrar"><Dot color={c.color} />{c.name}</button>
                <button className="icon-btn small" onClick={() => toggle(c)} aria-label={c.archived ? 'Reactivar' : 'Archivar'}>
                  {c.archived ? '↺' : '✕'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function Settings({ onLogout, authRequired }) {
  const { base, reload } = useData();
  return (
    <section className="page">
      <h2>Ajustes</h2>
      <div className="card">
        <h3>General</h3>
        <Field label="Moneda principal" hint="La de los totales del resumen.">
          <select value={base} onChange={async (e) => { await put('/settings', { base_currency: e.target.value }); await reload(); }}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <div className="actions">
          <a className="btn" href="/api/export.csv">Exportar movimientos (CSV)</a>
          {authRequired && <button className="btn" onClick={onLogout}>Cerrar sesión</button>}
        </div>
      </div>
      <Rates />
      <Categories />
    </section>
  );
}
