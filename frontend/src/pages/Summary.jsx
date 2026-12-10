import { go } from '../router.js';
import { money, monthName, shortDate, STATUS, todayStr } from '../format.js';
import { useData, useFetch } from '../store.jsx';
import MonthPicker from '../MonthPicker.jsx';
import { Dot, Empty } from '../ui.jsx';

function StatementLine({ st }) {
  const entries = Object.entries(st.totals).filter(([, t]) => t.charged || t.paid || t.refunded);
  if (!entries.length) return <span className="muted">Sin consumos</span>;
  return entries.map(([cur, t]) => <span key={cur} className="amount">{money(t.balance, cur)}</span>);
}

export default function Summary({ params }) {
  const month = params.mes ?? todayStr().slice(0, 7);
  const { base, accounts, cards } = useData();
  const { data } = useFetch(`/summary?month=${month}`);

  if (!accounts.length && !cards.length) {
    return (
      <section className="page">
        <div className="card onboarding">
          <h2>Empezá por tus cuentas</h2>
          <p>Cargá tus cuentas (banco, efectivo, billeteras, cuentas en dólares) y tus tarjetas de crédito con su día de cierre y vencimiento.</p>
          <div className="actions">
            <button className="btn primary" onClick={() => go('/cuentas', { nueva: 1 })}>Agregar cuenta</button>
            <button className="btn" onClick={() => go('/tarjetas', { nueva: 1 })}>Agregar tarjeta</button>
          </div>
        </div>
      </section>
    );
  }
  if (!data) return <section className="page"><p className="muted">Cargando…</p></section>;
  const maxCat = Math.max(1, ...data.by_category.map((c) => c.total));

  return (
    <section className="page">
      <MonthPicker value={month} onChange={(m) => go('/', { mes: m })} />

      {data.missing_rates.length > 0 && (
        <p className="warn">
          Falta la cotización de {data.missing_rates.join(', ')} a {base}: esos montos no se suman en los totales.{' '}
          <a href="#/ajustes">Cargar cotización</a>
        </p>
      )}

      <div className="kpis">
        <div className="kpi"><span>Patrimonio</span><strong>{money(data.net_worth, base)}</strong>
          <small>Cuentas {money(data.assets, base)} − tarjetas {money(data.card_debt, base)}</small></div>
        <div className="kpi"><span>Ingresos de {monthName(month)}</span><strong className="pos">{money(data.income, base)}</strong></div>
        <div className="kpi"><span>Gastos de {monthName(month)}</span><strong className="neg">{money(data.expense, base)}</strong></div>
        <div className="kpi"><span>Balance del mes</span>
          <strong className={data.income - data.expense >= 0 ? 'pos' : 'neg'}>{money(data.income - data.expense, base)}</strong></div>
      </div>

      <div className="grid2">
        <div className="card">
          <h3>Gastos por categoría</h3>
          {data.by_category.length === 0 ? <Empty>No hay gastos este mes.</Empty> : (
            <ul className="bars">
              {data.by_category.map((c) => (
                <li key={c.category_id ?? 0}>
                  <button className="bar-row" onClick={() => go('/movimientos', { mes: month, categoria: c.category_id ?? '' })}>
                    <span className="bar-label"><Dot color={c.color} />{c.name}</span>
                    <span className="amount">{money(c.total, base)}</span>
                    <span className="bar"><span style={{ width: `${(c.total / maxCat) * 100}%`, background: c.color }} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="stack">
          <div className="card">
            <h3>Cuentas</h3>
            <ul className="list">
              {data.accounts.map((a) => (
                <li key={a.id}>
                  <button className="list-row" onClick={() => go('/movimientos', { cuenta: a.id })}>
                    <span><Dot color={a.color} />{a.name}</span>
                    <span className="amount">{money(a.balance, a.currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="card">
            <h3>Tarjetas</h3>
            {data.cards.length === 0 ? <Empty>No hay tarjetas.</Empty> : (
              <ul className="list">
                {data.cards.map((c) => {
                  const last = c.last_statement;
                  const pending = last.status === 'closed' || last.status === 'overdue';
                  return (
                    <li key={c.id}>
                      <button className="list-row two" onClick={() => go(`/tarjetas/${c.id}`)}>
                        <span><Dot color={c.color} />{c.name}</span>
                        <span className="right">
                          <small className="muted">Actual (cierra {shortDate(c.current_statement.closing_date)})</small>
                          <StatementLine st={c.current_statement} />
                        </span>
                        {pending && (
                          <span className="right full">
                            <span className={`tag ${STATUS[last.status].cls}`}>Vence {shortDate(last.due_date)}</span>
                            <StatementLine st={last} />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
