'use client';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useTitle } from '@/components/AppProvider';

/* About / Privacy / Terms inside the app frame, so opening them never interrupts the music.
   (The public /about, /privacy and /terms pages stay for the login screen.) */
const PAGES: Record<string, { title: string; body: string }> = {
  about: { title: 'About', body: 'Vibe Hai is a solo music player: search any song as you type, a queue that follows your taste, synced lyrics, playlists and your own Wrapped. Songs play through the YouTube player.' },
  terms: { title: 'Terms', body: 'Vibe Hai is provided as is, for personal use. Music is played through YouTube and stays subject to its terms. Be kind with the service and keep your login to yourself.' },
  privacy: { title: 'Privacy', body: 'Vibe Hai stores your account (email, username, password hash), likes, playlists, queue and listening history so the app can work for you. Your listening history is only used for your queue and your own Wrapped.' },
};

export default function Info({ params }: { params: { page: string } }) {
  const p = PAGES[params.page];
  useTitle((p?.title || 'About') + ' · Vibe Hai');
  if (!p) notFound();
  return (
    <>
      <h1 className="title">{p.title}</h1>
      <p className="mute" style={{ maxWidth: 640, lineHeight: 1.6 }}>{p.body}</p>
      <p style={{ marginTop: 20, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {Object.entries(PAGES).filter(([k]) => k !== params.page).map(([k, v]) => <Link key={k} className="btn sm" href={'/info/' + k}>{v.title}</Link>)}
      </p>
    </>
  );
}
