'use client';
import { useState } from 'react';
import Logo from './Logo';
import Icon from './Icon';

export default function Auth({ onAuth }: { onAuth: (u: any) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [f, setF] = useState({ id: '', email: '', username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function submit(e: any) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const body = mode === 'login' ? { id: f.id, password: f.password } : { email: f.email, username: f.username, password: f.password };
    try {
      const r = await fetch(`/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (r.ok) onAuth(d.user);
      else setErr(d.error || 'Something went wrong. Try again.');
    } catch {
      setErr('Could not reach the server. Check your connection.');
    }
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="auth-glow" aria-hidden="true" />
      <section className="auth-card">
        <div className="auth-art">
          <Logo kind="word" reveal />
          <p className="tagline">Your music. Your queue. Your vibe.</p>
        </div>

        <form onSubmit={submit} noValidate={false}>
          <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>

          <div className="tabs" style={{ ['--x' as any]: mode === 'login' ? '0%' : '100%' }} role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setErr(''); }}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setErr(''); }}>Sign up</button>
          </div>

          {mode === 'login' ? (
            <label className="field">
              <span>Email or username</span>
              <input value={f.id} onChange={set('id')} autoComplete="username" required />
            </label>
          ) : (
            <>
              <label className="field">
                <span>Email</span>
                <input type="email" value={f.email} onChange={set('email')} autoComplete="email" required />
              </label>
              <label className="field">
                <span>Username</span>
                <input value={f.username} onChange={set('username')} autoComplete="username" required />
              </label>
            </>
          )}

          <label className="field">
            <span>Password</span>
            <div className="pw">
              <input type={show ? 'text' : 'password'} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'signup' ? 8 : undefined} required />
              <button type="button" className="ib bare" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon n={show ? 'eyeoff' : 'eye'} size={18} /></button>
            </div>
            {mode === 'signup' && <small>Use at least 8 characters.</small>}
          </label>

          {err && <p className="err" role="alert" key={err}>{err}</p>}

          <button className="btn solid wide" disabled={busy}>{busy ? 'Please wait' : mode === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
      </section>
    </main>
  );
}
