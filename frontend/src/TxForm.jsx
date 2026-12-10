import { useMemo, useState } from 'react';
import { del, post, put } from './api.js';
import { addMonths, CURRENCIES, money, monthName, todayStr } from './format.js';
import { useData } from './store.jsx';
import { ErrorText, Field, Modal, MoneyInput, Segmented } from './ui.jsx';

// Alta y edición de movimientos (gasto, ingreso, transferencia).
export default function TxForm({ tx, defaults = {}, onClose }) {
  const { accounts, cards, categories, reload } = useData();
  const editing = Boolean(tx);
  const activeAccounts = accounts.filter((a) => !a.archived || a.id === tx?.account_id || a.id === tx?.to_account_id);
  const activeCards = cards.filter((c) => !c.archived || c.id === tx?.card_id);

  const firstSource = defaults.card_id ? `card:${defaults.card_id}`
    : defaults.account_id ? `acc:${defaults.account_id}`
    : activeCards[0] ? `card:${activeCards[0].id}`
    : activeAccounts[0] ? `acc:${activeAccounts[0].id}` : '';

  const [f, setF] = useState(() => tx ? {
    kind: tx.kind,
    source: tx.card_id ? `card:${tx.card_id}` : `acc:${tx.account_id}`,
    to_account_id: tx.to_account_id ?? '',
    amount: tx.amount,
    to_amount: tx.to_amount,
    currency: tx.currency,
    date: tx.date,
    description: tx.description,
    category_id: tx.category_id ?? '',
    notes: tx.notes ?? '',
    installments: 1,
    statement_month: tx.statement_month ?? '',
  } : {
    kind: defaults.kind ?? 'expense',
    source: firstSource,
    to_account_id: '',
    amount: null,
    to_amount: null,
    currency: '',
    date: todayStr(),
    description: '',
    category_id: '',
    notes: '',
    installments: 1,
    statement_month: '',
  });
  const [groupScope, setGroupScope] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));

  // Las transferencias son solo entre cuentas.
  const changeKind = (kind) => setF((s) => ({
    ...s,
    kind,
    category_id: '',
    source: kind === 'transfer' && s.source.startsWith('card:') && activeAccounts[0] ? `acc:${activeAccounts[0].id}` : s.source,
  }));

  const [srcType, srcId] = f.source.split(':');
  const card = srcType === 'card' ? cards.find((c) => c.id === Number(srcId)) : null;
  const account = srcType === 'acc' ? accounts.find((a) => a.id === Number(srcId)) : null;
  const toAccount = accounts.find((a) => a.id === Number(f.to_account_id));
  const currency = card ? (f.currency || card.currency) : account?.currency ?? 'ARS';
  const crossCurrency = f.kind === 'transfer' && account && toAccount && account.currency !== toAccount.currency;
  const cats = categories.filter((c) => c.kind === (f.kind === 'income' ? 'income' : 'expense') && (!c.archived || c.id === tx?.category_id));
  const isGroup = Boolean(tx?.installment_group);

  const statementOptions = useMemo(() => {
    if (!card) return [];
    const now = card.current_statement.month;
    return [-2, -1, 0, 1, 2, 3].map((i) => addMonths(now, i));
  }, [card]);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (!f.amount) return setError('Ingresá un monto');
    setBusy(true);
    try {
      if (editing) {
        const body = {
          description: f.description,
          category_id: f.category_id || null,
          notes: f.notes,
          amount: f.amount,
          date: f.date,
        };
        if (crossCurrency) body.to_amount = f.to_amount;
        if (card && f.statement_month && f.statement_month !== tx.statement_month) body.statement_month = f.statement_month;
        await put(`/transactions/${tx.id}${isGroup && groupScope ? '?scope=group' : ''}`, body);
      } else {
        const body = {
          kind: f.kind,
          date: f.date,
          description: f.description,
          amount: f.amount,
          notes: f.notes || undefined,
        };
        if (f.kind === 'transfer') {
          Object.assign(body, { account_id: account?.id, to_account_id: Number(f.to_account_id) || undefined });
          if (crossCurrency) body.to_amount = f.to_amount;
        } else {
          body.category_id = f.category_id || undefined;
          if (card) {
            Object.assign(body, { card_id: card.id, currency });
            if (f.kind === 'expense' && Number(f.installments) > 1) body.installments = Number(f.installments);
            if (f.statement_month) body.statement_month = f.statement_month;
          } else {
            body.account_id = account?.id;
          }
        }
        await post('/transactions', body);
      }
      await reload();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const msg = isGroup && groupScope
      ? `¿Borrar las ${tx.installment_total} cuotas de esta compra?`
      : '¿Borrar este movimiento?';
    if (!window.confirm(msg)) return;
    await del(`/transactions/${tx.id}${isGroup && groupScope ? '?scope=group' : ''}`);
    await reload();
    onClose();
  }

  const title = editing ? 'Editar movimiento' : 'Nuevo movimiento';
  const perInstallment = f.amount && f.installments > 1 ? Math.trunc(f.amount / f.installments) : null;

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {!editing && (
          <Segmented value={f.kind} onChange={changeKind}
            options={[['expense', 'Gasto'], ['income', 'Ingreso'], ['transfer', 'Transferencia']]} />
        )}

        <div className="row">
          <Field label={f.kind === 'expense' && card ? 'Monto total' : 'Monto'}>
            <MoneyInput value={f.amount} onChange={set('amount')} autoFocus={!editing} required />
          </Field>
          {card && !editing ? (
            <Field label="Moneda">
              <select value={currency} onChange={set('currency')}>
                {[...new Set([card.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Moneda"><input value={currency} disabled /></Field>
          )}
        </div>

        {f.kind === 'transfer' ? (
          <>
            <Field label="Desde">
              <select value={f.source} onChange={set('source')} disabled={editing}>
                {activeAccounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
            <Field label="Hacia">
              <select value={f.to_account_id} onChange={set('to_account_id')} disabled={editing} required>
                <option value="">Elegí una cuenta</option>
                {activeAccounts.filter((a) => a.id !== account?.id).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
            {crossCurrency && (
              <Field label={`Monto recibido en ${toAccount.currency}`}
                hint={f.amount && f.to_amount ? `Cotización: ${(Math.max(f.amount, f.to_amount) / Math.min(f.amount, f.to_amount)).toFixed(2)}` : null}>
                <MoneyInput value={f.to_amount} onChange={set('to_amount')} required />
              </Field>
            )}
          </>
        ) : (
          <>
            <Field label={f.kind === 'income' ? 'Entra en' : 'Pagado con'}>
              <select value={f.source} onChange={set('source')} disabled={editing}>
                {activeCards.length > 0 && (
                  <optgroup label="Tarjetas">
                    {activeCards.map((c) => <option key={c.id} value={`card:${c.id}`}>💳 {c.name}</option>)}
                  </optgroup>
                )}
                <optgroup label="Cuentas">
                  {activeAccounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name} ({a.currency})</option>)}
                </optgroup>
              </select>
            </Field>
            {card && f.kind === 'expense' && !editing && (
              <div className="row">
                <Field label="Cuotas" hint={perInstallment ? `${f.installments} × ${money(perInstallment, currency)}` : null}>
                  <select value={f.installments} onChange={set('installments')}>
                    {[1, 2, 3, 4, 5, 6, 9, 10, 12, 18, 24].map((n) => <option key={n} value={n}>{n === 1 ? 'Sin cuotas' : n}</option>)}
                  </select>
                </Field>
              </div>
            )}
            {card && (
              <Field label={isGroup ? 'Resumen de esta cuota' : 'Resumen'}>
                <select value={f.statement_month} onChange={set('statement_month')}>
                  {!editing && <option value="">Automático según la fecha</option>}
                  {[...new Set([...(f.statement_month ? [f.statement_month] : []), ...statementOptions])].sort()
                    .map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
                </select>
              </Field>
            )}
            <Field label="Categoría">
              <select value={f.category_id} onChange={set('category_id')}>
                <option value="">Sin categoría</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </>
        )}

        <Field label="Descripción">
          <input value={f.description} onChange={set('description')} placeholder="Ej: Supermercado" />
        </Field>
        <div className="row">
          <Field label="Fecha"><input type="date" value={f.date} onChange={set('date')} required /></Field>
        </div>
        <Field label="Notas"><input value={f.notes} onChange={set('notes')} /></Field>

        {isGroup && (
          <label className="check">
            <input type="checkbox" checked={groupScope} onChange={(e) => setGroupScope(e.target.checked)} />
            Aplicar a las {tx.installment_total} cuotas (descripción, categoría y notas; borrar las borra todas)
          </label>
        )}

        <ErrorText error={error} />
        <div className="actions">
          {editing && <button type="button" className="btn danger" onClick={remove}>Borrar</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}
