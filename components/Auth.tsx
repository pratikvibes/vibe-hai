'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from './Icon';

function pwStrength(pw: string) {
  if (!pw) return { score: 0, label: '' };
  if (pw.length < 8) return { score: 1, label: 'Too short' };
  const hasNum = /\d/.test(pw);
  const hasLetter = /[a-zA-Z]/.test(pw);
  const hasSym = /[^a-zA-Z0-9]/.test(pw);
  if (pw.length >= 12 || hasSym) return { score: 4, label: 'Strong' };
  if (hasNum && hasLetter) return { score: 3, label: 'Good' };
  return { score: 2, label: 'Okay' };
}

export default function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get('next') || '/';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  const [f, setF] = useState({ id: '', email: '', username: '', password: '' });
  const [err, setErr] = useState('');
  const [fieldErr, setFieldErr] = useState<{ id?: boolean; email?: string; username?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [mob, setMob] = useState(false);

  useEffect(() => {
    setMob(window.matchMedia('(max-width: 899.98px)').matches);
  }, []);

  // Return password to hidden if tab loses focus for >30s
  useEffect(() => {
    let t: any;
    const onBlur = () => { t = setTimeout(() => setShow(false), 30_000); };
    const onFocus = () => clearTimeout(t);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => { clearTimeout(t); window.removeEventListener('blur', onBlur); window.removeEventListener('focus', onFocus); };
  }, []);

  const set = (k: string) => (e: any) => {
    setF({ ...f, [k]: e.target.value });
    setFieldErr((prev) => ({ ...prev, [k]: undefined, id: undefined }));
  };

  const checkCaps = (e: React.KeyboardEvent) => {
    setCaps(e.getModifierState('CapsLock'));
  };

  const blurEmail = () => {
    if (mode === 'signup' && f.email && !/^\S+@\S+\.\S+$/.test(f.email.trim())) {
      setFieldErr((p) => ({ ...p, email: 'Enter a valid email' }));
    }
  };
  const blurUser = () => {
    if (mode === 'signup' && f.username && !/^[a-z0-9_]{3,20}$/i.test(f.username.trim())) {
      setFieldErr((p) => ({ ...p, username: 'Username: 3-20 letters, numbers or _' }));
    }
  };

  async function submit(e: any) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setFieldErr({});
    const body = mode === 'login' ? { id: f.id, password: f.password } : { email: f.email, username: f.username, password: f.password };
    try {
      const r = await fetch(`/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (r.ok) {
        setOk(true);
        const cd = document.querySelector('.auth2-cd');
        cd?.classList.add('fast');
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        setTimeout(() => router.replace(safeNext), reduced ? 0 : 320);
        return;
      }
      const msg = d.error || 'Something went wrong. Try again.';
      setErr(msg);
      if (msg.includes('valid email')) setFieldErr({ email: msg });
      else if (msg.startsWith('Username')) setFieldErr({ username: msg });
      else if (msg.includes('8 characters')) setFieldErr({ password: msg });
      else if (msg.includes('already taken')) setFieldErr({ email: msg, username: msg });
      else if (msg.includes('Wrong email/username')) setFieldErr({ id: true, password: msg });
    } catch {
      setErr('Could not reach the server. Check your connection.');
    }
    setBusy(false);
  }

  const strength = pwStrength(f.password);
  const loginHref = safeNext !== '/' ? `/login?next=${encodeURIComponent(safeNext)}` : '/login';
  const signupHref = safeNext !== '/' ? `/signup?next=${encodeURIComponent(safeNext)}` : '/signup';

  return (
    <div className="auth2-col">
      <div>
        <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="sub">{mode === 'login' ? 'Log in to pick up your queue.' : 'Free. Your playlists, likes and queue stay with you.'}</p>
      </div>

      <nav className="seg" aria-label="Authentication mode">
        <Link href={loginHref} aria-current={mode === 'login' ? 'page' : undefined}>Log in</Link>
        <Link href={signupHref} aria-current={mode === 'signup' ? 'page' : undefined}>Sign up</Link>
      </nav>

      <form onSubmit={submit} method="post" className="auth2-fields">
        {mode === 'login' ? (
          <label className={'field big' + (fieldErr.id ? ' bad' : '')}>
            <span>Email or username</span>
            <input
              value={f.id}
              onChange={set('id')}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              autoFocus={!mob}
              aria-invalid={Boolean(fieldErr.id)}
              aria-describedby={err ? 'auth-err' : undefined}
              required
            />
          </label>
        ) : (
          <>
            <label className={'field big' + (fieldErr.email ? ' bad' : '')}>
              <span>Email</span>
              <input
                type="email"
                inputMode="email"
                value={f.email}
                onChange={set('email')}
                onBlur={blurEmail}
                autoComplete="email"
                autoCapitalize="none"
                enterKeyHint="next"
                autoFocus={!mob}
                aria-invalid={Boolean(fieldErr.email)}
                aria-describedby={fieldErr.email ? 'err-email' : undefined}
                required
              />
              {fieldErr.email && <span id="err-email" className="fe"><Icon n="warn" size={14} />{fieldErr.email}</span>}
            </label>
            <label className={'field big' + (fieldErr.username ? ' bad' : '')}>
              <div className="field-head">
                <span>Username</span>
                <small>{f.username.length}/20</small>
              </div>
              <input
                value={f.username}
                onChange={set('username')}
                onBlur={blurUser}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={20}
                enterKeyHint="next"
                aria-invalid={Boolean(fieldErr.username)}
                aria-describedby={fieldErr.username ? 'err-user' : 'hint-user'}
                required
              />
              {fieldErr.username ? (
                <span id="err-user" className="fe"><Icon n="warn" size={14} />{fieldErr.username}</span>
              ) : (
                <small id="hint-user">3-20 letters, numbers or _ &middot; saved in lowercase</small>
              )}
            </label>
          </>
        )}

        <label className={'field big' + (fieldErr.password ? ' bad' : '')}>
          <span>Password</span>
          <div className="pw">
            <input
              type={show ? 'text' : 'password'}
              value={f.password}
              onChange={set('password')}
              onKeyUp={checkCaps}
              onKeyDown={checkCaps}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              enterKeyHint="go"
              minLength={mode === 'signup' ? 8 : undefined}
              aria-invalid={Boolean(fieldErr.password)}
              aria-describedby={fieldErr.password ? 'err-pw' : undefined}
              required
            />
            <button type="button" className="ib bare" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'}>
              <Icon n={show ? 'eyeoff' : 'eye'} size={18} />
            </button>
          </div>
          {caps && <span className="caps-warn" role="status"><Icon n="warn" size={14} />Caps Lock is on</span>}
          {mode === 'signup' && (
            <>
              <div className="meter4" data-s={strength.score} aria-hidden="true"><i /><i /><i /><i /></div>
              <div className="meter-row">
                <small>Use at least 8 characters.</small>
                {strength.label && <span className="meter-lbl">{strength.label}</span>}
              </div>
            </>
          )}
          {fieldErr.password && mode === 'signup' && <span id="err-pw" className="fe"><Icon n="warn" size={14} />{fieldErr.password}</span>}
        </label>

        {err && <p id="auth-err" className="err" role="alert" key={err}><Icon n="warn" size={16} />{err}</p>}

        <div className="auth2-cta">
          <button className={'btn solid wide' + (ok ? ' ok' : '')} disabled={busy || ok} aria-busy={busy}>
            {ok ? '✓ Signed in' : busy ? 'Please wait' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </div>
      </form>

      <p className="auth2-note">You stay signed in for 30 days on this device.</p>
      <p className="auth2-alt">
        {mode === 'login' ? (
          <>New here? <Link href={signupHref}>Create an account</Link></>
        ) : (
          <>Already have an account? <Link href={loginHref}>Log in</Link></>
        )}
      </p>
      <div className="auth2-links">
        <Link href="/about">About</Link>
        <span>&middot;</span>
        <Link href="/privacy">Privacy</Link>
        <span>&middot;</span>
        <Link href="/terms">Terms</Link>
      </div>
    </div>
  );
}
