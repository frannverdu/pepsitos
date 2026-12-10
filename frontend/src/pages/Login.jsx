import { useState } from 'react';
import { post } from '../api.js';
import { ErrorText, Field } from '../ui.jsx';

export default function Login({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  async function submit(e) {
    e.preventDefault();
    try {
      await post('/login', { password });
      onLogin();
    } catch (err) { setError(err.message); }
  }
  return (
    <main className="login">
      <form className="card form" onSubmit={submit}>
        <img src="/icon.svg" alt="" width="56" height="56" />
        <h1>Finanzas</h1>
        <Field label="Contraseña">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" />
        </Field>
        <ErrorText error={error} />
        <button className="btn primary">Entrar</button>
      </form>
    </main>
  );
}
