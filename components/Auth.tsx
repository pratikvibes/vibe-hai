'use client';
import { useState } from 'react';
export default function Auth({ onAuth }: { onAuth: (u: any) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [f, setF] = useState({ id: '', email: '', username: '', password: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  async function submit(e: any) {
    e.preventDefault(); setBusy(true); setErr('');
    const body = mode === 'login' ? { id: f.id, password: f.password } : { email: f.email, username: f.username, password: f.password };
    const r = await fetch(`/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json(); setBusy(false);
    r.ok ? onAuth(d.user) : setErr(d.error || 'Something went wrong');
  }
  return (
    <main className="auth">
      <img className="auth-mark" src="/logo-mark.png" alt="Vibe Hai" />
      <img className="auth-word" src="/logo-wordmark.png" alt="Vibe Hai" />
      <form className="auth-card" onSubmit={submit}>
        <div className="seg">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Log in</button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>Sign up</button>
        </div>
        {mode === 'login' ? (
          <input placeholder="Email or username" value={f.id} onChange={set('id')} autoComplete="username" required />
        ) : (<>
          <input type="email" placeholder="Email" value={f.email} onChange={set('email')} autoComplete="email" required />
          <input placeholder="Username" value={f.username} onChange={set('username')} autoComplete="username" required />
        </>)}
        <input type="password" placeholder="Password (8+ characters)" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn solid" disabled={busy}>{busy ? 'Please wait' : mode === 'login' ? 'Log in' : 'Create account'}</button>
      </form>
    </main>
  );
}
