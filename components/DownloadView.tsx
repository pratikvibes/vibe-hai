'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import Logo from './Logo';
import { APP } from '@/lib/appinfo';

type Plat = 'android' | 'ios' | 'desktop';

const LYR = ['Dream a little louder', 'Let the night play on', 'stay a little longer', 'Forever starts here', 'One more song'];

const TABS: { k: Plat; label: string; steps: string[]; tip: string }[] = [
  { k: 'android', label: 'Android', tip: 'Android warns for any app that is not from the Play Store. Only install the file from this page.',
    steps: ['Tap Download APK and wait for the file to finish.', 'Open the file. If asked, allow installs from your browser (Settings > Install unknown apps).', 'Tap Install, open Vibe Hai and log in with your account.'] },
  { k: 'ios', label: 'iPhone', tip: 'iPhone cannot install APK files. Adding to the Home Screen gives you the same full-screen app.',
    steps: ['Open this site in Safari (not inside another app).', 'Tap the Share button at the bottom of the screen.', 'Choose Add to Home Screen, then tap Add.'] },
  { k: 'desktop', label: 'Computer', tip: 'Works in Chrome and Edge. Your queue and playlists are the same everywhere.',
    steps: ['Open Vibe Hai in Chrome or Edge.', 'Click the install icon at the right end of the address bar.', 'Launch it from your desktop or taskbar like any app.'] },
];

const TILES = [
  { k: 'lyrics', i: 'lyrics', t: 'Synced lyrics', d: 'Lines follow the song. Off by a beat? Tap the line you hear and it locks on.', wide: true },
  { k: 'queue', i: 'queue', t: 'A queue that learns', d: 'Autoplay keeps similar songs coming when your queue ends.' },
  { k: 'wrapped', i: 'stats', t: 'Your Wrapped', d: 'See what you actually listen to, any time of year.' },
  { k: 'play', i: 'play', t: 'Plays on', d: 'Keeps going while you switch apps, so the vibe never drops.', wide: true },
  { k: 'lists', i: 'heart', t: 'Playlists and likes', d: 'Build, reorder and keep everything in one place.', wide: true },
  { k: 'import', i: 'import', t: 'Import from Spotify', d: 'Bring your playlists with you in a minute.' },
];

const FAQ = [
  ['Is it safe?', 'Only install the APK from this page. Android shows a warning for every app that is not from the Play Store, and that is normal.'],
  ['Do I need a new account?', 'No. Log in with the same email or username you use on the website and everything is already there.'],
  ['How do I update?', 'Come back to this page, download the newest version and install it over the old one. Your data stays.'],
  ['Is it free?', 'Yes. No ads and no subscription.'],
];

export default function DownloadView() {
  const [plat, setPlat] = useState<Plat>('desktop');
  const [tab, setTab] = useState<Plat>('android');
  const [evt, setEvt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);
  const [toast, setToast] = useState('');
  const [js, setJs] = useState(false);
  const [stick, setStick] = useState(false);
  const [n, setN] = useState(2);
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const heroCta = useRef<HTMLDivElement>(null);
  const tt = useRef<any>(null);
  const ready = !!APP.apkUrl;

  const say = (m: string) => { setToast(m); clearTimeout(tt.current); tt.current = setTimeout(() => setToast(''), 3800); };

  useEffect(() => {
    setJs(true);
    const ua = navigator.userAgent;
    const p: Plat = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) ? 'ios' : 'desktop';
    setPlat(p); setTab(p === 'desktop' ? 'android' : p);
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    const bip = (e: Event) => { e.preventDefault(); setEvt(e); };
    const done = () => { setInstalled(true); setEvt(null); };
    window.addEventListener('beforeinstallprompt', bip); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', bip); window.removeEventListener('appinstalled', done); };
  }, []);

  // phone lyrics tick
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') setN((x) => x + 1); }, 2600);
    return () => clearInterval(t);
  }, []);

  // reveal on scroll
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.dp .rv'));
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [js]);

  // sticky mobile bar once the hero button scrolls away
  useEffect(() => {
    const el = heroCta.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setStick(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // phone tilts toward the pointer (desktop only)
  const tilt = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !stage.current) return;
    const r = stage.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    stage.current.style.setProperty('--ry', (-8 + x * 14).toFixed(1) + 'deg');
    stage.current.style.setProperty('--rx', (4 - y * 10).toFixed(1) + 'deg');
  };
  const untilt = () => { stage.current?.style.removeProperty('--ry'); stage.current?.style.removeProperty('--rx'); };

  // bento tiles: soft spotlight that follows the pointer
  const spot = (e: React.PointerEvent) => {
    const t = (e.target as HTMLElement).closest('.dp-tile') as HTMLElement | null;
    if (!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', e.clientX - r.left + 'px'); t.style.setProperty('--my', e.clientY - r.top + 'px');
  };

  async function install() {
    if (evt) {
      evt.prompt();
      const r = await evt.userChoice?.catch(() => null);
      if (r?.outcome === 'accepted') setInstalled(true);
      setEvt(null);
      return;
    }
    if (installed) return say('Already installed on this device.');
    setTab(plat === 'desktop' ? 'desktop' : plat);
    document.getElementById('install')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    say(plat === 'ios' ? 'Tap Share, then Add to Home Screen.' : 'Use your browser menu: Install app or Add to Home screen.');
  }

  async function share() {
    const url = location.href;
    try {
      if ((navigator as any).share) { await (navigator as any).share({ title: 'Vibe Hai', text: 'Get Vibe Hai on your phone', url }); return; }
      await navigator.clipboard.writeText(url); say('Link copied. Open it on your phone.');
    } catch { /* cancelled */ }
  }

  const dlBtn = (cls: string) => ready ? (
    <a className={cls} href={APP.apkUrl} download rel="noopener" onClick={() => say('Download started. Open the file when it finishes.')}>
      <Icon n="download" size={20} /><span>Download APK</span>
    </a>
  ) : (
    <button className={cls} onClick={() => say('The APK is not uploaded yet. It is coming soon.')}>
      <Icon n="download" size={20} /><span>Download APK</span><em className="dp-soon">Soon</em>
    </button>
  );

  const cur = TABS.find((t) => t.k === tab)!;
  const stats = [['Version', APP.version], ['Size', APP.size || 'Soon'], ['Android', APP.minAndroid + '+'], ['Updated', APP.updated || 'Soon']];

  return (
    <main className={'dp' + (js ? ' js' : '')} ref={root}>
      <header className="dp-top">
        <Link href="/login" aria-label="Vibe Hai home"><Logo kind="word" className="dp-logo" /></Link>
        <nav aria-label="Page"><a href="#features">Features</a><a href="#install">Install</a><a href="#faq">FAQ</a></nav>
        <Link className="btn sm" href="/login">Log in</Link>
      </header>

      {/* ---------- hero ---------- */}
      <section className="dp-hero">
        <div className="dp-copy">
          <span className="dp-badge"><i />Android · v{APP.version}{!ready && <b>Coming soon</b>}</span>
          <h1>Your music,<br />now in your <em>pocket.</em></h1>
          <p className="dp-sub">Search any song, follow synced lyrics, and keep your queue, playlists and likes with you. Same account as the website.</p>

          <div className="dp-cta" ref={heroCta}>
            {dlBtn('dp-btn main')}
            {installed
              ? <span className="dp-ok"><Icon n="check" size={16} />Installed on this device</span>
              : <button className="dp-btn ghost" onClick={install}><Icon n="plus" size={18} /><span>Install from browser</span></button>}
          </div>
          <p className="dp-trust"><span>Free</span><span>No ads</span><span>Your account</span><button onClick={share}>Send link to phone</button></p>

          {plat === 'ios' && <p className="dp-hint"><Icon n="info" size={16} />iPhone: the APK is Android only. Add this site to your Home Screen instead.</p>}
          {plat === 'desktop' && <p className="dp-hint"><Icon n="info" size={16} />On a computer? Open this page on your Android phone, or use Vibe Hai right in the browser.</p>}
        </div>

        <div className="dp-stage" ref={stage} onPointerMove={tilt} onPointerLeave={untilt} aria-hidden="true">
          <i className="dp-ring r1" /><i className="dp-ring r2" /><i className="dp-ring r3" />
          <div className="dp-phone">
            <i className="dp-notch" />
            <div className="dp-screen">
              <div className="dp-sb"><span>9:41</span><span className="dp-bat" /></div>
              <p className="dp-np">Now playing</p>
              <div className="dp-disc"><i className="dp-sheen" /><i className="dp-lab" /></div>
              <div className="dp-meta"><b>Neon Hours</b><span>Vibe Hai</span></div>
              <div className="dp-prog"><i /></div>
              <div className="dp-lyr">
                {[-2, -1, 0, 1, 2].map((d) => {
                  const k = n + d;
                  return <p key={k} className={d === 0 ? 'on' : ''} style={{ '--d': d, '--o': [1, 0.35, 0.14][Math.abs(d)] } as React.CSSProperties}>{LYR[((k % LYR.length) + LYR.length) % LYR.length]}</p>;
                })}
              </div>
              <div className="dp-ctl"><Icon n="prev" size={22} solid /><span><Icon n="pause" size={22} solid /></span><Icon n="next" size={22} solid /></div>
            </div>
          </div>
          <div className="dp-chip c1"><Icon n="lyrics" size={16} />Lyrics in sync</div>
          <div className="dp-chip c2"><Icon n="queue" size={16} />Up next, picked for you</div>
          <div className="dp-chip c3"><Icon n="heart" size={16} solid />Added to Liked</div>
        </div>
      </section>

      {/* ---------- facts ---------- */}
      <dl className="dp-facts rv">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

      {/* ---------- features ---------- */}
      <section className="dp-sec" id="features">
        <header className="rv"><span className="dp-eye">What you get</span><h2>Everything the website does, one tap away.</h2></header>
        <div className="dp-bento" onPointerMove={spot}>
          {TILES.map((t, i) => (
            <article key={t.k} className={'dp-tile rv' + (t.wide ? ' wide' : '')} data-k={t.k} style={{ transitionDelay: i * 60 + 'ms' }}>
              <span className="dp-ti"><Icon n={t.i} size={22} /></span>
              <h3>{t.t}</h3>
              <p>{t.d}</p>
              {t.k === 'lyrics' && <div className="dp-mini ly"><span>Dream a little louder</span><b>stay a little longer</b><span>Let the night play on</span></div>}
              {t.k === 'wrapped' && <div className="dp-mini bars">{[40, 72, 55, 90, 64, 80].map((h, j) => <i key={j} style={{ '--h': h + '%', '--i': j } as React.CSSProperties} />)}</div>}
              {t.k === 'play' && <div className="dp-mini eq">{Array.from({ length: 18 }, (_, j) => <i key={j} style={{ '--i': j } as React.CSSProperties} />)}</div>}
              {t.k === 'queue' && <div className="dp-mini rows"><i /><i /><i /></div>}
            </article>
          ))}
        </div>
      </section>

      {/* ---------- install ---------- */}
      <section className="dp-sec" id="install">
        <header className="rv"><span className="dp-eye">Install</span><h2>Ready in about a minute.</h2></header>
        <div className="dp-tabs rv" role="tablist" aria-label="Device">
          {TABS.map((t) => (
            <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>
              {t.label}{plat === t.k && <small>your device</small>}
            </button>
          ))}
        </div>
        <div className="dp-panel rv" key={tab} role="tabpanel">
          <ol className="dp-steps">
            {cur.steps.map((s, i) => <li key={i} style={{ animationDelay: i * 110 + 'ms' }}><i>{i + 1}</i><span>{s}</span></li>)}
          </ol>
          <p className="dp-tip"><Icon n="info" size={16} />{cur.tip}</p>
          {tab === 'android' && <div className="dp-panel-cta">{dlBtn('dp-btn main sm')}</div>}
        </div>
      </section>

      {/* ---------- faq ---------- */}
      <section className="dp-sec narrow" id="faq">
        <header className="rv"><span className="dp-eye">Good to know</span><h2>Quick answers.</h2></header>
        <div className="dp-faq rv">
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}<Icon n="down" size={18} /></summary><p>{a}</p></details>)}
        </div>
      </section>

      {/* ---------- final call ---------- */}
      <section className="dp-final rv">
        <h2>Take Vibe Hai with you.</h2>
        <p>Your queue, lyrics and playlists, wherever you go.</p>
        <div className="dp-cta center">{dlBtn('dp-btn light')}</div>
      </section>

      <footer className="dp-foot"><Link href="/about">About</Link><Link href="/help">Help &amp; Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><span>&copy; Vibe Hai</span></footer>

      <div className={'dp-sticky' + (stick ? ' on' : '')} aria-hidden={!stick}>{dlBtn('dp-btn main')}</div>
      {toast && <div className="dp-toast" role="status" key={toast}>{toast}</div>}
    </main>
  );
}