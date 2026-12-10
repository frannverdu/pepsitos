import { useState } from 'react';
import { del, post, put } from '../api.js';
import { go } from '../router.js';
import { ACCOUNT_TYPES, CURRENCIES, money } from '../format.js';
import { useData } from '../store.jsx';
import { Dot, Empty, ErrorText, Field, Modal, MoneyInput } from '../ui.jsx';

const COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#16a34a', '#ea580c', '#ca8a04', '#334155'];

function AccountForm({ account, onClose }) {
  const { base, reload } = useData();
  const [f, setF] = useState(account ?? { name: '', type: 'bank', currency: base, initial_balance: 0, color: COLORS[0] });
  const [error, setError] = useState(null);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));

  async function submit(e) {
    e.preventDefault();
    const body = { name: f.name, type: f.type, currency: f.currency, initial_balance: f.initial_balance ?? 0, color: f.color };
    try {
      if (account) await put(`/accounts/${account.id}`, body);
      else await post('/accounts', body);
      await reload();
      onClose();
    } catch (err) { setError(err.message); }
  }
  async function archive() {
    await put(`/accounts/${account.id}`, { archived: !account.archived });
    await reload();
    onClose();
  }
  async function remove() {
    if (!window.confirm(`¿Borrar ${account.name} y todos sus movimientos? No se puede deshacer.`)) return;
    await del(`/accounts/${account.id}`);
    await reload();
    onClose();
  }

  return (
    <Modal title={account ? 'Editar cuenta' : 'Nueva cuenta'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label="Nombre"><input value={f.name} onChange={set('name')} placeholder="Ej: Caja de ahorro" required autoFocus /></Field>
        <div className="row">
          <Field label="Tipo">
            <select value={f.type} onChange={set('type')}>
              {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Moneda">
            <select value={f.currency} onChange={set('currency')}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
        </div>
        <Field label="Saldo inicial" hint="El saldo que tenía la cuenta antes del primer movimiento que cargues.">
          <MoneyInput value={f.initial_balance} onChange={set('initial_balance')} />
        </Field>
        <Field label="Color">
          <div className="colors">
            {COLORS.map((c) => (
              <button type="button" key={c} className={`swatch ${f.color === c ? 'on' : ''}`} style={{ background: c }}
                onClick={() => set('color')(c)} aria-label={c} />
            ))}
          </div>
        </Field>
        <ErrorText error={error} />
        <div className="actions">
          {account && <button type="button" className="btn danger" onClick={remove}>Borrar</button>}
          {account && <button type="button" className="btn" onClick={archive}>{account.archived ? 'Reactivar' : 'Archivar'}</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary">Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Accounts({ params }) {
  const { accounts } = useData();
  const [form, setForm] = useState(params.nueva ? { account: null } : null);

  // Totales por moneda de las cuentas activas.
  const totals = {};
  for (const a of accounts) if (!a.archived) totals[a.currency] = (totals[a.currency] ?? 0) + a.balance;

  return (
    <section className="page">
      <div className="page-head">
        <h2>Cuentas</h2>
        <button className="btn primary" onClick={() => setForm({ account: null })}>Agregar</button>
      </div>
      {accounts.length === 0 ? <Empty>Todavía no cargaste cuentas.</Empty> : (
        <>
          <div className="totals">
            {Object.entries(totals).map(([cur, v]) => <span key={cur}>{cur}: <strong>{money(v, cur)}</strong></span>)}
          </div>
          <ul className="list card">
            {accounts.map((a) => (
              <li key={a.id} className={a.archived ? 'archived' : ''}>
                <div className="list-row static">
                  <button className="plain" onClick={() => go('/movimientos', { cuenta: a.id })}>
                    <Dot color={a.color} />{a.name}
                    <small className="muted"> · {ACCOUNT_TYPES[a.type] ?? a.type}{a.archived ? ' · archivada' : ''}</small>
                  </button>
                  <span className="right">
                    <span className={`amount ${a.balance < 0 ? 'neg' : ''}`}>{money(a.balance, a.currency)}</span>
                    <button className="icon-btn" onClick={() => setForm({ account: a })} aria-label={`Editar ${a.name}`}>✎</button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {form && <AccountForm account={form.account} onClose={() => setForm(null)} />}
    </section>
  );
}
