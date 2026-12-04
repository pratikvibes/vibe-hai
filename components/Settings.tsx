'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import { Dialog } from './Views';
import { api } from '@/lib/types';
import { useApp } from './AppProvider';

/* crop to a centred square and shrink, so the saved photo stays small */
async function toAvatar(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas'); c.width = c.height = 256;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 256, 256);
  return c.toDataURL('image/jpeg', 0.85);
}

export default function Settings({ section, user, onUser, say, onLogout, autoplay, setAutoplay }: any) {
  const A = useApp();
  const router = useRouter();
  const [leave, setLeave] = useState<string | null>(null);
  const [name, setName] = useState(user.display_name || '');
  const [uname, setUname] = useState(user.username || '');
  const [email, setEmail] = useState(user.email || '');
  const [avatar, setAvatar] = useState<string | null>(user.avatar || null);
  const [over, setOver] = useState(false); const [saving, setSaving] = useState(false); const [err, setErr] = useState('');
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [pwBusy, setPwBusy] = useState(false); const [pwErr, setPwErr] = useState('');
  const [confirm, setConfirm] = useState<'' | 'history' | 'account'>(''); const [delPw, setDelPw] = useState(''); const [delErr, setDelErr] = useState('');
  const pick = useRef<HTMLInputElement>(null);

  const dirty = name !== (user.display_name || '') || uname !== user.username || email !== user.email || avatar !== (user.avatar || null);
  const file = async (f?: File | null) => {
    if (!f || !f.type.startsWith('image/')) return;
    try { setAvatar(await toAvatar(f)); } catch { say('Could not read that image'); }
  };

  // Ctrl+V / Cmd+V an image anywhere on this page
  useEffect(() => {
    if (section !== 'profile' && section !== 'all') return;
    const h = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files || []).find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); file(f); }
    };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, [section]); // eslint-disable-line

  // unsaved changes: ask before leaving through any link, and before closing the tab
  useEffect(() => {
    if ((section !== 'profile' && section !== 'all') || !dirty) return;
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.origin !== location.origin || a.pathname === location.pathname) return;
      e.preventDefault(); e.stopPropagation(); setLeave(a.pathname + a.search);
    };
    const unload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    document.addEventListener('click', click, true); window.addEventListener('beforeunload', unload);
    return () => { document.removeEventListener('click', click, true); window.removeEventListener('beforeunload', unload); };
  }, [section, dirty]);

  const save = async () => {
    setSaving(true); setErr('');
    const body: any = {};
    if (name !== (user.display_name || '')) body.display_name = name;
    if (uname !== user.username) body.username = uname;
    if (email !== user.email) body.email = email;
    if (avatar !== (user.avatar || null)) body.avatar = avatar;
    const d = await api('/api/account', 'PATCH', body);
    setSaving(false);
    if (d.error) return setErr(d.error);
    onUser(d.user); say('Profile saved');
  };
  const reset = () => { setName(user.display_name || ''); setUname(user.username); setEmail(user.email); setAvatar(user.avatar || null); setErr(''); };

  const changePw = async () => {
    setPwErr('');
    if (pw !== pw2) return setPwErr('The two new passwords do not match');
    setPwBusy(true);
    const d = await api('/api/account', 'PATCH', { current_password: cur, new_password: pw });
    setPwBusy(false);
    if (d.error) return setPwErr(d.error);
    setCur(''); setPw(''); setPw2(''); say('Password updated');
  };

  const doConfirm = async () => {
    setDelErr('');
    const d = await api('/api/account', 'DELETE', confirm === 'account' ? { what: 'account', password: delPw } : { what: 'history' });
    if (d.error) return setDelErr(d.error);
    if (confirm === 'account') return onLogout();
    setConfirm(''); say('Listening history cleared');
  };

  const initial = (name || uname || '?')[0].toUpperCase();
  const show = (x: string) => section === 'all' || section === x; // 'all' = every card on one scrolling page
  return (
    <div className="set">
      {show('profile') && <section className="set-card">
        <h3>Profile{dirty && <i className="dirty" title="Unsaved changes" aria-label="Unsaved changes" />}</h3>
        <div className="pf">
          <div className="pf-av">
            <div className={'avdrop' + (over ? ' over' : '') + (avatar ? ' has' : '')} style={avatar ? { backgroundImage: `url("${avatar}")` } : undefined}
              role="button" tabIndex={0} aria-label="Change profile photo" onClick={() => pick.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.current?.click(); } }}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); file(e.dataTransfer.files[0]); }}>
              {!avatar && <span className="init">{initial}</span>}
              <span className="hint"><Icon n="image" size={26} />{avatar ? 'Change photo' : 'Choose photo'}</span>
            </div>
            <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { file(e.target.files?.[0]); e.target.value = ''; }} />
            <p className="pf-note">Drag a picture here, press Ctrl+V to paste one, or click the circle.</p>
            {avatar && <button className="btn sm" onClick={() => setAvatar(null)}>Remove photo</button>}
          </div>
          <div className="pf-f">
            <label className="field"><span>Display name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={uname} /><small>Shown on your playlists. Leave empty to use your username.</small></label>
            <label className="field"><span>Username</span><input value={uname} onChange={(e) => setUname(e.target.value)} maxLength={20} autoCapitalize="none" spellCheck={false} /><small>3-20 letters, numbers or _. You can log in with it.</small></label>
            <label className="field"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" spellCheck={false} /></label>
            {err && <div className="err" role="alert">{err}</div>}
            <div className="set-actions">
              <button className="btn" disabled={!dirty || saving} onClick={reset}>Discard</button>
              <button className="btn solid" disabled={!dirty || saving} onClick={save}>{saving ? 'Saving...' : 'Save changes'}</button>
            </div>
          </div>
        </div>
      </section>}

      {show('password') && <section className="set-card">
        <h3>Password</h3>
        <div className="pw-grid">
          <label className="field"><span>Current password</span><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></label>
          <label className="field"><span>New password</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /><small>At least 8 characters.</small></label>
          <label className="field"><span>Repeat new password</span><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" onKeyDown={(e) => { if (e.key === 'Enter' && cur && pw) changePw(); }} /></label>
        </div>
        {pwErr && <div className="err" role="alert">{pwErr}</div>}
        <div className="set-actions"><button className="btn solid" disabled={!cur || !pw || !pw2 || pwBusy} onClick={changePw}>{pwBusy ? 'Updating...' : 'Update password'}</button></div>
      </section>}

      {show('playback') && <section className="set-card">
        <h3>Playback</h3>
        <div className="set-row">
          <div><b>Autoplay</b><span>When your queue ends, keep playing similar songs.</span></div>
          <button className={'switch' + (autoplay ? ' on' : '')} role="switch" aria-checked={autoplay} aria-label="Autoplay" onClick={() => setAutoplay(!autoplay)}><i /></button>
        </div>
        <div className="set-row">
          <div><b>Reduce motion</b><span>Stops the spinning record and most animations. Also turns off tap vibration on phones.</span></div>
          <button className={'switch' + (A.reduceMotion ? ' on' : '')} role="switch" aria-checked={A.reduceMotion} aria-label="Reduce motion" onClick={() => A.setReduceMotion(!A.reduceMotion)}><i /></button>
        </div>
      </section>}

      {show('data') && <section className="set-card">
        <h3>Your data</h3>
        <div className="set-row">
          <div><b>Clear listening history</b><span>Resets your Wrapped stats. Playlists and liked songs stay.</span></div>
          <button className="btn sm danger" onClick={() => { setDelErr(''); setConfirm('history'); }}>Clear</button>
        </div>
        <div className="set-row">
          <div><b>Log out</b><span>Signed in as {user.email}</span></div>
          <button className="btn sm" onClick={onLogout}><Icon n="logout" size={16} />Log out</button>
        </div>
        <div className="set-row danger">
          <div><b>Delete account</b><span>Removes your playlists, likes, queue and history for good.</span></div>
          <button className="btn sm danger" onClick={() => { setDelErr(''); setDelPw(''); setConfirm('account'); }}><Icon n="trash" size={16} />Delete</button>
        </div>
      </section>}

      {leave && (
        <Dialog onClose={() => setLeave(null)} title="Discard changes">
          <h3 className="dlg-title">Discard changes?</h3>
          <p className="mute">Your profile edits have not been saved.</p>
          <div className="dlg-actions">
            <button className="btn" onClick={() => setLeave(null)}>Keep editing</button>
            <button className="btn solid danger" onClick={() => { const to = leave; setLeave(null); setAvatar(user.avatar || null); setName(user.display_name || ''); setUname(user.username); setEmail(user.email); setTimeout(() => router.push(to!), 0); }}>Discard</button>
          </div>
        </Dialog>
      )}

      {confirm && (
        <Dialog onClose={() => setConfirm('')} title={confirm === 'account' ? 'Delete account' : 'Clear history'}>
          <h3 className="dlg-title">{confirm === 'account' ? 'Delete your account?' : 'Clear listening history?'}</h3>
          <p className="mute">{confirm === 'account' ? 'This cannot be undone. Type your password to confirm.' : 'Your Wrapped stats start again from zero.'}</p>
          {confirm === 'account' && <label className="field"><span>Password</span><input type="password" autoFocus value={delPw} onChange={(e) => setDelPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && delPw) doConfirm(); }} /></label>}
          {delErr && <div className="err" role="alert">{delErr}</div>}
          <div className="dlg-actions">
            <button className="btn" onClick={() => setConfirm('')}>Cancel</button>
            <button className="btn solid danger" disabled={confirm === 'account' && !delPw} onClick={doConfirm}>{confirm === 'account' ? 'Delete account' : 'Clear history'}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}