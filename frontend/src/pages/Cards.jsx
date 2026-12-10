import { useState } from 'react';
import { del, post, put } from '../api.js';
import { go } from '../router.js';
import { addMonths, CURRENCIES, money, monthName, shortDate, STATUS, todayStr } from '../format.js';
import { useData, useFetch } from '../store.jsx';
import TxForm from '../TxForm.jsx';
import { TxRow } from './Transactions.jsx';
import { Dot, Empty, ErrorText, Field, Modal, MoneyInput } from '../ui.jsx';

const COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#334155'];

function CardForm({ card, onClose }) {
  const { accounts, base, reload } = useData();
  const [f, setF] = useState(card ?? {
    name: '', currency: base, credit_limit: null, closing_day: 25, due_day: 5,
    pay_account_id: accounts[0]?.id ?? '', color: COLORS[0],
  });
  const [error, setError] = useState(null);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));

  async function submit(e) {
    e.preventDefault();
    const body = {
      name: f.name, currency: f.currency, credit_limit: f.credit_limit ?? 0,
      closing_day: Number(f.closing_day), due_day: Number(f.due_day),
      pay_account_id: f.pay_account_id || null, color: f.color,
    };
    try {
      if (card) await put(`/cards/${card.id}`, body);
      else await post('/cards', body);
      await reload();
      onClose();
    } catch (err) { setError(err.message); }
  }
  async function archive() {
    await put(`/cards/${card.id}`, { archived: !card.archived });
    await reload();
    onClose();
  }
  async function remove() {
    if (!window.confirm(`¿Borrar ${card.name} y todos sus movimientos? No se puede deshacer.`)) return;
    await del(`/cards/${card.id}`);
    await reload();
    go('/tarjetas');
    onClose();
  }

  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <Modal title={card ? 'Editar tarjeta' : 'Nueva tarjeta'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label="Nombre"><input value={f.name} onChange={set('name')} placeholder="Ej: Visa Galicia" required autoFocus /></Field>
        <div className="row">
          <Field label="Límite"><MoneyInput value={f.credit_limit} onChange={set('credit_limit')} /></Field>
          <Field label="Moneda del límite">
            <select value={f.currency} onChange={set('currency')}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
        </div>
        <div className="row">
          <Field label="Día de cierre">
            <select value={f.closing_day} onChange={set('closing_day')}>{days.map((d) => <option key={d}>{d}</option>)}</select>
          </Field>
          <Field label="Día de vencimiento">
            <select value={f.due_day} onChange={set('due_day')}>{days.map((d) => <option key={d}>{d}</option>)}</select>
          </Field>
        </div>
        <p className="field-hint">Si un mes el banco corre las fechas, cargá las reales desde ese resumen.</p>
        <Field label="Cuenta con la que la pagás">
          <select value={f.pay_account_id ?? ''} onChange={set('pay_account_id')}>
            <option value="">—</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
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
          {card && <button type="button" className="btn danger" onClick={remove}>Borrar</button>}
          {card && <button type="button" className="btn" onClick={archive}>{card.archived ? 'Reactivar' : 'Archivar'}</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary">Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

function Usage({ card }) {
  if (!card.credit_limit) return null;
  const pct = Math.min(100, Math.max(0, (card.used / card.credit_limit) * 100));
  return (
    <div className="usage">
      <span className="bar"><span style={{ width: `${pct}%`, background: pct > 85 ? '#dc2626' : card.color ?? '#0f766e' }} /></span>
      <small className="muted">Disponible {money(card.available, card.currency)} de {money(card.credit_limit, card.currency)}</small>
    </div>
  );
}

function Totals({ totals }) {
  const entries = Object.entries(totals).filter(([, t]) => t.charged || t.paid || t.refunded);
  if (!entries.length) return <span className="muted">$ 0,00</span>;
  return (
    <span className="totals-inline">
      {entries.map(([cur, t]) => <span key={cur} className="amount">{money(t.balance, cur)}</span>)}
    </span>
  );
}

export function CardsList({ params }) {
  const { cards } = useData();
  const [form, setForm] = useState(params.nueva ? {} : null);
  return (
    <section className="page">
      <div className="page-head">
        <h2>Tarjetas</h2>
        <button className="btn primary" onClick={() => setForm({})}>Agregar</button>
      </div>
      {cards.length === 0 && <Empty>Todavía no cargaste tarjetas.</Empty>}
      <div className="cards-grid">
        {cards.map((c) => (
          <button key={c.id} className={`credit-card ${c.archived ? 'archived' : ''}`} style={{ '--cc': c.color ?? '#0f766e' }}
            onClick={() => go(`/tarjetas/${c.id}`)}>
            <span className="cc-name">{c.name}</span>
            <span className="cc-sub">Cierra el {c.closing_day} · vence el {c.due_day}</span>
            <span className="cc-row">
              <span>Resumen actual</span>
              <Totals totals={c.current_statement.totals} />
            </span>
            <Usage card={c} />
          </button>
        ))}
      </div>
      {form && <CardForm onClose={() => setForm(null)} />}
    </section>
  );
}

export function CardDetail({ id }) {
  const { cards } = useData();
  const card = cards.find((c) => c.id === id);
  const { data: statements } = useFetch(card ? `/cards/${id}/statements` : null);
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!card) return <section className="page"><p className="muted">Cargando…</p></section>;

  return (
    <section className="page">
      <div className="page-head">
        <button className="btn link" onClick={() => go('/tarjetas')}>‹ Tarjetas</button>
        <span className="spacer" />
        <button className="btn" onClick={() => setEdit(true)}>Editar</button>
        <button className="btn primary" onClick={() => setAdding(true)}>Nuevo gasto</button>
      </div>
      <div className="card">
        <h2><Dot color={card.color} />{card.name}</h2>
        <p className="muted">Cierra el {card.closing_day} · vence el {card.due_day}</p>
        <Usage card={card} />
      </div>
      <h3>Resúmenes</h3>
      <ul className="list card">
        {(statements ?? []).map((s) => (
          <li key={s.month}>
            <button className="list-row" onClick={() => go(`/tarjetas/${id}/${s.month}`)}>
              <span>
                <strong>{monthName(s.month)}</strong>{' '}
                <span className={`tag ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                <br />
                <small className="muted">Cierre {shortDate(s.closing_date)} · vence {shortDate(s.due_date)}</small>
              </span>
              <Totals totals={s.totals} />
            </button>
          </li>
        ))}
      </ul>
      {edit && <CardForm card={card} onClose={() => setEdit(false)} />}
      {adding && <TxForm defaults={{ card_id: id }} onClose={() => setAdding(false)} />}
    </section>
  );
}

function PayForm({ statement, card, onClose }) {
  const { accounts, reload } = useData();
  const owed = Object.entries(statement.totals).filter(([, t]) => t.balance > 0);
  const [cur, setCur] = useState(owed[0]?.[0] ?? card.currency);
  const defaultAccount = accounts.find((a) => a.currency === cur && a.id === card.pay_account_id)
    ?? accounts.find((a) => a.currency === cur) ?? accounts.find((a) => a.id === card.pay_account_id) ?? accounts[0];
  const [accountId, setAccountId] = useState(defaultAccount?.id ?? '');
  const account = accounts.find((a) => a.id === Number(accountId));
  const balance = statement.totals[cur]?.balance ?? 0;
  const [toAmount, setToAmount] = useState(balance > 0 ? balance : null);
  // Monto debitado de la cuenta cuando su moneda no es la del resumen.
  const [amount, setAmount] = useState(null);
  const [date, setDate] = useState(todayStr());
  const [error, setError] = useState(null);
  const cross = account && account.currency !== cur;

  async function submit(e) {
    e.preventDefault();
    try {
      await post('/transactions', {
        kind: 'card_payment', card_id: card.id, statement_month: statement.month, account_id: account.id,
        to_currency: cur, amount: cross ? amount : toAmount, to_amount: toAmount, date,
      });
      await reload();
      onClose();
    } catch (err) { setError(err.message); }
  }

  return (
    <Modal title={`Pagar resumen de ${monthName(statement.month)}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="row">
          <Field label="Monto a cancelar"><MoneyInput value={toAmount} onChange={setToAmount} required autoFocus /></Field>
          <Field label="Moneda del resumen">
            <select value={cur} onChange={(e) => {
              setCur(e.target.value);
              const b = statement.totals[e.target.value]?.balance ?? 0;
              setToAmount(b > 0 ? b : null);
              setAmount(null);
            }}>
              {[...new Set([...Object.keys(statement.totals), card.currency])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Pagado desde">
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Field>
        {cross && (
          <Field label={`Debitado en ${account.currency}`} hint="Ej: pagar el saldo en dólares con pesos.">
            <MoneyInput value={amount} onChange={setAmount} required />
          </Field>
        )}
        <Field label="Fecha"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <ErrorText error={error} />
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary">Registrar pago</button>
        </div>
      </form>
    </Modal>
  );
}

function DatesForm({ statement, card, onClose }) {
  const { reload } = useData();
  const [closing, setClosing] = useState(statement.closing_date);
  const [due, setDue] = useState(statement.due_date);
  const save = async (body) => {
    await put(`/cards/${card.id}/statements/${statement.month}`, body);
    await reload();
    onClose();
  };
  return (
    <Modal title="Fechas reales del resumen" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save({ closing_date: closing, due_date: due }); }}>
        <p className="field-hint">Las compras se reacomodan entre resúmenes según la nueva fecha de cierre.</p>
        <div className="row">
          <Field label="Cierre"><input type="date" value={closing} onChange={(e) => setClosing(e.target.value)} required /></Field>
          <Field label="Vencimiento"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></Field>
        </div>
        <div className="actions">
          {statement.overridden && <button type="button" className="btn" onClick={() => save({})}>Volver a las fechas habituales</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary">Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

export function StatementDetail({ id, month }) {
  const { reload } = useData();
  const { data } = useFetch(`/cards/${id}/statements/${month}`);
  const [editing, setEditing] = useState(null);
  const [modal, setModal] = useState(null);
  if (!data) return <section className="page"><p className="muted">Cargando…</p></section>;
  const { card } = data;

  async function removePayment(p) {
    if (!window.confirm('¿Borrar este pago?')) return;
    await del(`/transactions/${p.id}`);
    await reload();
  }

  return (
    <section className="page">
      <div className="page-head">
        <button className="btn link" onClick={() => go(`/tarjetas/${id}`)}>‹ {card.name}</button>
        <span className="spacer" />
        <button className="btn" onClick={() => go(`/tarjetas/${id}/${addMonths(month, -1)}`)} aria-label="Resumen anterior">‹</button>
        <button className="btn" onClick={() => go(`/tarjetas/${id}/${addMonths(month, 1)}`)} aria-label="Resumen siguiente">›</button>
      </div>

      <div className="card">
        <h2>{card.name} · {monthName(month)} <span className={`tag ${STATUS[data.status].cls}`}>{STATUS[data.status].label}</span></h2>
        <p className="muted">
          Cierre {shortDate(data.closing_date)} · vence {shortDate(data.due_date)}{data.overridden && ' (fechas reales)'}{' '}
          <button className="btn link small" onClick={() => setModal('dates')}>Cambiar fechas</button>
        </p>
        <table className="stmt-totals">
          <thead><tr><th /><th>Consumos</th><th>Reintegros</th><th>Pagado</th><th>Saldo</th></tr></thead>
          <tbody>
            {Object.entries(data.totals).map(([cur, t]) => (
              <tr key={cur}>
                <th>{cur}</th>
                <td>{money(t.charged, cur)}</td>
                <td>{money(t.refunded, cur)}</td>
                <td>{money(t.paid, cur)}</td>
                <td><strong>{money(t.balance, cur)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
        {Object.keys(data.totals).length === 0 && <Empty>Sin consumos.</Empty>}
        <div className="actions">
          <button className="btn" onClick={() => setModal('add')}>Agregar gasto</button>
          <button className="btn primary" onClick={() => setModal('pay')}>Registrar pago</button>
        </div>
      </div>

      {data.payments.length > 0 && (
        <>
          <h3>Pagos</h3>
          <ul className="list card">
            {data.payments.map((p) => (
              <li key={p.id} className="list-row static">
                <span>{shortDate(p.date)} · {p.account_name}</span>
                <span className="right">
                  <span className="amount pos">{money(p.to_amount, p.to_currency)}</span>
                  {p.currency !== p.to_currency && <small className="muted">({money(p.amount, p.currency)})</small>}
                  <button className="icon-btn" onClick={() => removePayment(p)} aria-label="Borrar pago">🗑</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Consumos</h3>
      <ul className="tx-list card">
        {data.items.map((t) => <TxRow key={t.id} t={{ ...t, card_name: null }} onClick={setEditing} />)}
      </ul>

      {editing && <TxForm tx={editing} onClose={() => setEditing(null)} />}
      {modal === 'add' && <TxForm defaults={{ card_id: id }} onClose={() => setModal(null)} />}
      {modal === 'pay' && <PayForm statement={data} card={card} onClose={() => setModal(null)} />}
      {modal === 'dates' && <DatesForm statement={data} card={card} onClose={() => setModal(null)} />}
    </section>
  );
}
