'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from './Icon';
import Logo from './Logo';
import { APP } from '@/lib/appinfo';

type Plat = 'android' | 'ios' | 'desktop';
const FEATURES = [
  { i: 'lyrics', t: 'Synced lyrics', d: 'Lines follow the song, even after you switch apps.' },
  { i: 'queue', t: 'Smart queue', d: 'A queue that learns your taste.' },
  { i: 'play', t: 'Background play', d: 'Keeps playing with the screen off.' },
  { i: 'stats', t: 'Your Wrapped', d: 'Your listening stats, any time.' },
];
const STEPS = [
  'Tap Download APK and wait for the file to finish.',
  'Open the file. If Android asks, allow installs from this browser (Settings > Install unknown apps).',
  'Tap Install, then open Vibe Hai and log in with your account.',
];

export default function DownloadView() {
  const [plat, setPlat] = useState<Plat>('desktop');
  const [evt, setEvt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    const ua = navigator.userAgent;
    setPlat(/android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) ? 'ios' : 'desktop');
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    const bip = (e: Event) => { e.preventDefault(); setEvt(e); };
    const done = () => { setInstalled(true); setEvt(null); };
    window.addEventListener('beforeinstallprompt', bip); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', bip); window.removeEventListener('appinstalled', done); };
  }, []);

  async function install() {
    if (!evt) return;
    evt.prompt();
    const r = await evt.userChoice?.catch(() => null);
    if (r?.outcome === 'accepted') setInstalled(true);
    setEvt(null);
  }

  const ready = !!APP.apkUrl;
  const meta = [['Version', APP.version], ['Size', APP.size || 'Soon'], ['Android', APP.minAndroid + '+'], ['Updated', APP.updated || 'Soon']];

  return (
    <main className="dl">
      <div className="dl-top"><Link href="/login" aria-label="Vibe Hai"><Logo kind="word" /></Link><Link className="btn sm ghost" href="/login">Log in</Link></div>

      <section className="dl-hero">
        <span className="dl-ic"><Icon n="phone" size={30} /></span>
        <h1>Vibe Hai for Android</h1>
        <p className="dl-sub">Your music, queue and synced lyrics in one tap from your home screen.</p>

        <div className="dl-cta">
          {ready ? (
            <a className="btn solid wide" href={APP.apkUrl} download rel="noopener"><Icon n="download" size={20} />Download APK</a>
          ) : (
            <button className="btn solid wide" onClick={() => setNote('The APK is not uploaded yet. It is coming soon, and this button will start the download as soon as it is.')}><Icon n="download" size={20} />Download APK</button>
          )}
          {note && <p className="dl-note" role="status">{note}</p>}
          {evt && !installed && <button className="btn wide" onClick={install}><Icon n="plus" size={18} />Install from browser</button>}
          {installed && <p className="dl-ok"><Icon n="check" size={16} />Already installed on this device</p>}
        </div>

        {plat === 'ios' && <p className="dl-hint"><Icon n="info" size={16} />iPhone: the APK is Android only. Open this site in Safari, tap Share, then Add to Home Screen.</p>}
        {plat === 'desktop' && <p className="dl-hint"><Icon n="info" size={16} />Open this page on your Android phone to install, or use Vibe Hai right here in the browser.</p>}
      </section>

      <dl className="dl-meta">{meta.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

      <section className="dl-sec">
        <h2>What you get</h2>
        <div className="dl-grid">{FEATURES.map((f) => <div className="dl-card" key={f.t}><Icon n={f.i} size={22} /><b>{f.t}</b><span>{f.d}</span></div>)}</div>
      </section>

      <section className="dl-sec">
        <h2>How to install</h2>
        <ol className="dl-steps">{STEPS.map((s, i) => <li key={i}><i>{i + 1}</i><span>{s}</span></li>)}</ol>
      </section>

      <section className="dl-sec">
        <h2>Good to know</h2>
        <details><summary>Is it safe?</summary><p>Only install the APK from this page. Android shows a warning for any app that is not from the Play Store.</p></details>
        <details><summary>Do I need a new account?</summary><p>No. Log in with the same email or username you use on the website and everything is there.</p></details>
        <details><summary>How do I update?</summary><p>Come back to this page, download the newest version and install it over the old one. Your data stays.</p></details>
      </section>

      <p className="auth2-links dl-foot"><Link href="/about">About</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></p>
    </main>
  );
}
