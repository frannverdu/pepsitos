import { useState } from 'react';
import { go } from '../router.js';
import { money, shortDate, todayStr } from '../format.js';
import { useData, useFetch } from '../store.jsx';
import MonthPicker from '../MonthPicker.jsx';
import TxForm from '../TxForm.jsx';
import { Dot, Empty } from '../ui.jsx';

const KIND_LABEL = { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia', card_payment: 'Pago de tarjeta' };

export function TxRow({ t, onClick, perspectiveAccount }) {
  let sign = t.kind === 'income' ? 1 : -1;
  let amount = t.amount;
  let cur = t.currency;
  if (t.kind === 'transfer' && perspectiveAccount && t.to_account_id === perspectiveAccount) {
    sign = 1;
    amount = t.to_amount;
    cur = t.to_currency;
  }
  if (t.kind === 'transfer' && !perspectiveAccount) sign = 0;
  const where = t.kind === 'transfer' ? `${t.account_name} → ${t.to_account_name}`
    : t.kind === 'card_payment' ? `${t.account_name} → ${t.card_name}`
    : t.card_name ? `💳 ${t.card_name}` : t.account_name;
  return (
    <li>
      <button className="tx-row" onClick={() => onClick?.(t)}>
        <Dot color={t.category_color ?? (t.kind === 'transfer' || t.kind === 'card_payment' ? '#64748b' : undefined)} />
        <span className="tx-main">
          <span className="tx-desc">
            {t.description || t.category_name || KIND_LABEL[t.kind]}
            {t.installment_total && <span className="tag">{t.installment_number}/{t.installment_total}</span>}
          </span>
          <small className="muted">{[t.category_name, where].filter(Boolean).join(' · ')}</small>
        </span>
        <span className={`amount ${sign > 0 ? 'pos' : sign < 0 ? '' : 'muted'}`}>
          {sign < 0 ? '−' : sign > 0 ? '+' : ''}{money(amount, cur)}
        </span>
      </button>
    </li>
  );
}

export default function Transactions({ params }) {
  const { accounts, cards, categories } = useData();
  const month = params.mes ?? todayStr().slice(0, 7);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState(params.q ?? '');
  // Los pagos de tarjeta se ven y se borran desde su resumen.
  const open = (t) => (t.kind === 'card_payment' ? go(`/tarjetas/${t.card_id}/${t.statement_month}`) : setEditing(t));
  const filters = { mes: month, cuenta: params.cuenta, tarjeta: params.tarjeta, categoria: params.categoria, q: params.q };
  const setFilter = (k, v) => go('/movimientos', { ...filters, [k]: v });

  const qs = new URLSearchParams({ month });
  if (params.cuenta) qs.set('account_id', params.cuenta);
  if (params.tarjeta) qs.set('card_id', params.tarjeta);
  if (params.categoria) qs.set('category_id', params.categoria);
  if (params.q) qs.set('q', params.q);
  const { data: rows } = useFetch(`/transactions?${qs}`);

  const byDate = new Map();
  for (const t of rows ?? []) {
    if (!byDate.has(t.date)) byDate.set(t.date, []);
    byDate.get(t.date).push(t);
  }
  const accId = params.cuenta ? Number(params.cuenta) : null;

  // Totales por moneda (solo gastos e ingresos).
  const totals = {};
  for (const t of rows ?? []) {
    if (t.kind !== 'expense' && t.kind !== 'income') continue;
    const x = (totals[t.currency] ??= { income: 0, expense: 0 });
    x[t.kind] += t.amount;
  }

  return (
    <section className="page">
      <MonthPicker value={month} onChange={(m) => setFilter('mes', m)} />
      <div className="filters">
        <select value={params.cuenta ? `acc:${params.cuenta}` : params.tarjeta ? `card:${params.tarjeta}` : ''}
          onChange={(e) => {
            const [type, id] = e.target.value.split(':');
            go('/movimientos', { ...filters, cuenta: type === 'acc' ? id : '', tarjeta: type === 'card' ? id : '' });
          }}>
          <option value="">Todas las cuentas y tarjetas</option>
          {accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>)}
          {cards.map((c) => <option key={c.id} value={`card:${c.id}`}>💳 {c.name}</option>)}
        </select>
        <select value={params.categoria ?? ''} onChange={(e) => setFilter('categoria', e.target.value)}>
          <option value="">Todas las categorías</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <form onSubmit={(e) => { e.preventDefault(); setFilter('q', search); }}>
          <input type="search" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
      </div>

      {Object.keys(totals).length > 0 && (
        <div className="totals">
          {Object.entries(totals).map(([cur, t]) => (
            <span key={cur}>
              <span className="pos">+{money(t.income, cur)}</span> <span className="neg">−{money(t.expense, cur)}</span>
            </span>
          ))}
        </div>
      )}

      {rows && rows.length === 0 && <Empty>No hay movimientos con estos filtros.</Empty>}
      {[...byDate.entries()].map(([d, list]) => (
        <div key={d} className="day">
          <h4>{shortDate(d)}</h4>
          <ul className="tx-list">
            {list.map((t) => <TxRow key={t.id} t={t} perspectiveAccount={accId} onClick={open} />)}
          </ul>
        </div>
      ))}
      {editing && <TxForm tx={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
