import { useCallback, useEffect, useState } from 'react';
import { get, post } from './api.js';
import { useRoute } from './router.js';
import { DataProvider, useData } from './store.jsx';
import TxForm from './TxForm.jsx';
import Summary from './pages/Summary.jsx';
import Transactions from './pages/Transactions.jsx';
import { CardDetail, CardsList, StatementDetail } from './pages/Cards.jsx';
import Accounts from './pages/Accounts.jsx';
import Settings from './pages/Settings.jsx';
import Login from './pages/Login.jsx';

const NAV = [
  ['/', 'Resumen', '◔'],
  ['/movimientos', 'Movimientos', '☰'],
  ['/tarjetas', 'Tarjetas', '▭'],
  ['/cuentas', 'Cuentas', '◫'],
  ['/ajustes', 'Ajustes', '⚙'],
];

function Shell({ authRequired, onLogout }) {
  const { parts, params, path } = useRoute();
  const { loaded, accounts, cards } = useData();
  const [adding, setAdding] = useState(false);
  const section = `/${parts[0] ?? ''}`;

  let page;
  if (!loaded) page = <section className="page"><p className="muted">Cargando…</p></section>;
  else if (section === '/movimientos') page = <Transactions params={params} key={path} />;
  else if (section === '/tarjetas' && parts[2]) page = <StatementDetail id={Number(parts[1])} month={parts[2]} key={path} />;
  else if (section === '/tarjetas' && parts[1]) page = <CardDetail id={Number(parts[1])} key={path} />;
  else if (section === '/tarjetas') page = <CardsList params={params} />;
  else if (section === '/cuentas') page = <Accounts params={params} />;
  else if (section === '/ajustes') page = <Settings onLogout={onLogout} authRequired={authRequired} />;
  else page = <Summary params={params} />;

  return (
    <div className="app">
      <nav className="nav">
        <span className="brand"><img src="/icon.svg" alt="" width="28" height="28" />Finanzas</span>
        {NAV.map(([to, label, icon]) => (
          <a key={to} href={`#${to}`} className={section === to ? 'active' : ''}>
            <span className="nav-icon" aria-hidden="true">{icon}</span>{label}
          </a>
        ))}
      </nav>
      <main>{page}</main>
      {loaded && (accounts.length > 0 || cards.length > 0) && (
        <button className="fab" onClick={() => setAdding(true)} aria-label="Nuevo movimiento">+</button>
      )}
      {adding && <TxForm onClose={() => setAdding(false)} />}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const check = useCallback(() => get('/session').then(setSession).catch(() => setSession({ authenticated: false, auth_required: true })), []);

  useEffect(() => {
    check();
    const on = () => setSession((s) => (s ? { ...s, authenticated: false } : s));
    window.addEventListener('fz:unauthorized', on);
    return () => window.removeEventListener('fz:unauthorized', on);
  }, [check]);

  if (!session) return null;
  if (!session.authenticated) return <Login onLogin={check} />;
  return (
    <DataProvider>
      <Shell authRequired={session.auth_required} onLogout={async () => { await post('/logout'); check(); }} />
    </DataProvider>
  );
}
