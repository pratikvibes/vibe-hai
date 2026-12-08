'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from './Icon';
import Logo from './Logo';

const TOPICS = ['Question', 'Bug report', 'Feature request', 'Account help', 'Other'] as const;

const FAQ: [string, string][] = [
  ['How do I find other users?', 'Type @ or @username in the search bar to see matching accounts right away, or switch to the People tab on Search.'],
  ['How do I loop part of a song (A-B)?', 'Open the section loop button in the player bar or full-screen player, set Start and End timestamps (or tap Use current), and turn Loop on.'],
  ['How do I preview timestamps on the seek bar?', 'Move your cursor along the song progress bar to see the exact timestamp before clicking to seek.'],
  ['How do I import playlists or sync lyrics?', 'Use Import in the menu to bring songs from a Spotify link or Exportify CSV. In Lyrics, tap any line to jump or adjust the sync offset.'],
  ['How do I install Vibe Hai on my phone or computer?', 'Open Get the app for the Android APK or browser install steps for iPhone, Chrome, and Edge.'],
];

type UserInfo = { id: number; username: string; email?: string; display_name?: string | null } | null;

export default function HelpView() {
  const [viewer, setViewer] = useState<UserInfo>(null);
  const [checked, setChecked] = useState(false);

  const [topic, setTopic] = useState<string>('Question');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sentTo, setSentTo] = useState('');

  useEffect(() => {
    let live = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        const u = d?.user || null;
        setViewer(u);
        setChecked(true);
        if (u) {
          setName((prev) => prev || u.display_name || u.username || '');
          setEmail((prev) => prev || u.email || '');
        }
      })
      .catch(() => {
        if (live) setChecked(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (name.trim().length < 2) { setErr('Please enter your name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { setErr('Please enter a valid email address.'); return; }
    if (message.trim().length < 10) { setErr('Please write at least 10 characters in your message.'); return; }

    setBusy(true);
    try {
      const r = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, name: name.trim(), email: email.trim(), message: message.trim(), website }),
      });
      const d = await r.json().catch(() => ({}));
      setBusy(false);
      if (!r.ok || d.error) {
        setErr(d.error || 'Could not send your message. Please try again.');
        return;
      }
      setSentTo(email.trim());
      setMessage('');
    } catch {
      setBusy(false);
      setErr('Network problem. Please try again.');
    }
  };

  return (
    <main className="help">
      <header className="help-bar">
        <Link className="glogo" href={viewer ? '/' : '/login'} aria-label="Vibe Hai">
          <Logo kind="word" />
        </Link>
        <div className="help-nav">
          {checked && viewer ? (
            <Link className="btn sm solid" href="/">Back to Vibe Hai</Link>
          ) : checked ? (
            <>
              <Link className="btn sm" href="/login">Log in</Link>
              <Link className="btn sm solid" href="/signup">Sign up</Link>
            </>
          ) : null}
        </div>
      </header>

      <section className="help-hero">
        <span className="kicker">Support</span>
        <h1 className="title">Help &amp; Contact</h1>
        <p className="mute">Quick answers about Vibe Hai and a direct way to reach us — whether you&apos;re signed in or browsing as a guest.</p>
      </section>

      <div className="help-grid">
        <section className="help-faq" aria-label="Frequently asked questions">
          <h2 className="sec">Common questions</h2>
          <div className="help-qs">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <div className="help-links-card">
            <b>Useful pages</b>
            <div className="help-quick">
              <Link href="/download"><Icon n="download" size={18} />Get the app</Link>
              <Link href="/about"><Icon n="info" size={18} />About Vibe Hai</Link>
              <Link href="/privacy"><Icon n="lock" size={18} />Privacy</Link>
              <Link href="/terms"><Icon n="list" size={18} />Terms</Link>
            </div>
          </div>
        </section>

        <section className="help-card" aria-label="Contact form">
          <div className="help-card-h">
            <span className="help-ic" aria-hidden="true"><Icon n="mail" size={20} /></span>
            <div>
              <h2>Send us a message</h2>
              <p className="mute small">
                {viewer ? `Signed in as @${viewer.username}` : 'No account required — we reply straight to your email.'}
              </p>
            </div>
          </div>

          {sentTo ? (
            <div className="help-sent" role="status">
              <span className="help-sent-ic" aria-hidden="true"><Icon n="check" size={32} /></span>
              <h3>Message sent</h3>
              <p className="mute">Thanks for reaching out. We&apos;ll reply to <b>{sentTo}</b> soon.</p>
              <div className="help-sent-act">
                <button type="button" className="btn" onClick={() => setSentTo('')}>Send another message</button>
                {viewer ? <Link className="btn solid" href="/">Back to music</Link> : <Link className="btn solid" href="/login">Back to log in</Link>}
              </div>
            </div>
          ) : (
            <form className="help-form" onSubmit={submit} noValidate>
              <label className="field">
                <span>Topic</span>
                <select value={topic} onChange={(e) => setTopic(e.target.value)}>
                  {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>

              <div className="help-row">
                <label className="field">
                  <span>Your name</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex"
                    maxLength={80}
                    autoComplete="name"
                    required
                  />
                </label>

                <label className="field">
                  <span>Email address</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    maxLength={160}
                    autoComplete="email"
                    required
                  />
                </label>
              </div>

              <label className="field">
                <span>Message <em className="cnt">{message.length}/4000</em></span>
                <textarea
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us what happened, share feedback, or ask a question..."
                  maxLength={4000}
                  required
                />
              </label>

              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="vh"
              />

              {err && <p className="err" role="alert">{err}</p>}

              <button type="submit" className="btn solid wide" disabled={busy} aria-busy={busy}>
                {busy ? 'Sending…' : 'Send message'}
              </button>
            </form>
          )}
        </section>
      </div>

      <footer className="help-foot">
        <Link href="/about">About</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/download">Get the app</Link>
        <span>&copy; Vibe Hai</span>
      </footer>
    </main>
  );
}
