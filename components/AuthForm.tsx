'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';

type Mode = 'login' | 'signup';
const EMAIL = /^\S+@\S+\.\S+$/, UNAME = /^[a-z0-9_]{3,20}$/i;

/** only same-site paths: a single leading slash, never // or /\ */
function safeNext(raw: string | null) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  return raw;
}

function strength(p: string) {
  if (!p) return 0;
  if (p.length < 8) return 1;
  const mixed = /[a-z]/i.test(p) && /\d/.test(p);
  if (p.length >= 12 || /[^a-z0-9]/i.test(p)) return 4;
  return mixed ? 3 : 2;
}
const SLABEL = ['', 'Too short', 'Okay', 'Good', 'Strong'];

export default function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const login = mode === 'login';
  const [f, setF] = useState({ id: '', email: '', username: '', password: '' });
  const [err, setErr] = useState('');
  const [bad, setBad] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const set = (k: string) => (e: any) => { setF({ ...f, [k]: e.target.value }); if (bad[k]) setBad({ ...bad, [k]: '' }); };

  useEffect(() => { // desktop focuses the first field; phones do not (the keyboard would cover the page)
    if (window.matchMedia('(min-width: 900px)').matches) first.current?.focus();
  }, []);
  useEffect(() => { // hide the password again after 30 s away from the page
    let t: any;
    const h = () => { clearTimeout(t); if (document.hidden) t = setTimeout(() => setShow(false), 30000); };
    document.addEventListener('visibilitychange', h);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', h); };
  }, []);

  const blur = (k: 'email' | 'username') => () => {
    if (login) return;
    if (k === 'email' && f.email && !EMAIL.test(f.email)) setBad((b) => ({ ...b, email: 'Enter a valid email' }));
    if (k === 'username' && f.username && !UNAME.test(f.username)) setBad((b) => ({ ...b, username: 'Username: 3-20 letters, numbers or _' }));
  };
  const key = (e: React.KeyboardEvent) => setCaps(e.getModifierState?.('CapsLock') || false);

  function mapError(m: string) {
    const b: Record<string, string> = {};
    if (/valid email/i.test(m)) b.email = m;
    else if (/^Username/i.test(m)) b.username = m;
    else if (/8 characters/i.test(m)) b.password = m;
    else if (/already taken/i.test(m)) { b.email = ' '; b.username = ' '; }
    else if (/Wrong email/i.test(m)) { b.id = ' '; b.password = ' '; }
    setBad(b);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(''); setBad({});
    const body = login ? { id: f.id, password: f.password } : { email: f.email, username: f.username, password: f.password };
    try {
      const r = await fetch(`/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (r.ok) {
        setOk(true);
        document.querySelector('.auth2')?.classList.add('fast'); // the brand disc speeds up for a moment
        const to = safeNext(new URLSearchParams(window.location.search).get('next'));
        setTimeout(() => router.replace(to), 350);
        return;
      }
      const m = d.error || 'Something went wrong. Try again.';
      setErr(m); mapError(m);
    } catch {
      setErr('Could not reach the server. Check your connection.');
    }
    setBusy(false);
  }

  const fe = (k: string) => (bad[k] && bad[k].trim() ? <p className="fe" id={`e-${k}`}><Icon n="warn" size={14} />{bad[k]}</p> : null);
  const cls = (k: string) => 'field big' + (bad[k] ? ' bad' : '');
  const s = strength(f.password);
  const nextQ = typeof window !== 'undefined' ? window.location.search : '';

  return (
    <div className="auth2-col">
      <nav className="seg" aria-label="Account">
        <Link href={'/login' + nextQ} aria-current={login ? 'page' : undefined}>Log in</Link>
        <Link href={'/signup' + nextQ} aria-current={!login ? 'page' : undefined}>Sign up</Link>
      </nav>
      <div>
        <h1>{login ? 'Welcome back' : 'Create your account'}</h1>
        <p className="sub">{login ? 'Log in to pick up your queue.' : 'Free. Your playlists, likes and queue stay with you.'}</p>
      </div>

      <form method="post" onSubmit={submit} className="auth2-fields">
        {login ? (
          <label className={cls('id')}>
            <span>Email or username</span>
            <input ref={first} value={f.id} onChange={set('id')} autoComplete="username" autoCapitalize="none" spellCheck={false} enterKeyHint="next" required aria-invalid={!!bad.id} />
          </label>
        ) : (
          <>
            <label className={cls('email')}>
              <span>Email</span>
              <input ref={first} type="email" inputMode="email" value={f.email} onChange={set('email')} onBlur={blur('email')} autoComplete="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" required aria-invalid={!!bad.email} aria-describedby="e-email" />
              {fe('email')}
            </label>
            <label className={cls('username')}>
              <span>Username <em className="cnt">{f.username.length}/20</em></span>
              <input value={f.username} onChange={set('username')} onBlur={blur('username')} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} enterKeyHint="next" required aria-invalid={!!bad.username} aria-describedby="e-username" />
              {fe('username') || <small>3&ndash;20 letters, numbers or _ &middot; saved in lowercase</small>}
            </label>
          </>
        )}

        <label className={cls('password')}>
          <span>Password</span>
          <div className="pw">
            <input type={show ? 'text' : 'password'} value={f.password} onChange={set('password')} onKeyDown={key} onKeyUp={key} autoComplete={login ? 'current-password' : 'new-password'} enterKeyHint="go" minLength={login ? undefined : 8} required aria-invalid={!!bad.password} aria-describedby="e-password" />
            <button type="button" className="ib bare" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'}><Icon n={show ? 'eyeoff' : 'eye'} size={18} /></button>
          </div>
          {fe('password')}
          {caps && <p className="caps" role="status"><Icon n="warn" size={14} />Caps Lock is on</p>}
          {!login && (
            <>
              <div className="meter4" data-s={s} aria-hidden="true"><i /><i /><i /><i /></div>
              <small>{s ? SLABEL[s] + ' \u00b7 ' : ''}Use at least 8 characters.</small>
            </>
          )}
        </label>

        {err && <p className="fe form-err" role="alert" key={err}><Icon n="warn" size={16} />{err}</p>}

        <div className="auth2-cta">
          <button className={'btn solid wide' + (ok ? ' ok' : '')} disabled={busy || ok} aria-busy={busy}>
            {ok ? <><Icon n="check" size={18} />Done</> : busy ? <>Please wait<span className="btn-eq" aria-hidden="true"><i /><i /><i /></span></> : login ? 'Log in' : 'Create account'}
          </button>
          <p className="auth2-note">You stay signed in for 30 days on this device.</p>
        </div>
      </form>

      <p className="auth2-alt">
        {login ? <>New here? <Link href={'/signup' + nextQ}>Create an account</Link></> : <>Already have an account? <Link href={'/login' + nextQ}>Log in</Link></>}
      </p>
      <Link className="getapp" href="/download"><Icon n="phone" size={22} /><div><b>Get the Android app</b><small>Download Vibe Hai for your phone</small></div><span className="go"><Icon n="right" size={18} /></span></Link>
      <p className="auth2-links"><Link href="/about">About</Link><Link href="/help">Help &amp; Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></p>
    </div>
  );
}
