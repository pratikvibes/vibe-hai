'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';
import { CATS, Cover, Empty } from '@/components/Rows';
import { SkelCards, SkelQuick } from '@/components/Skeletons';
import { api, type T } from '@/lib/types';

type Extra = { recent: T[]; because: { seed: T; tracks: T[] } | null; daily: T[] } | null;

function Shelf({ title, sub, tracks, name, playAll }: { title: string; sub?: string; tracks: T[]; name: string; playAll?: boolean }) {
  const { playNow, openMenu } = useApp();
  if (!tracks.length) return null;
  return (
    <section className="shelf">
      <div className="shelf-h"><div><h2 className="sec">{title}</h2>{sub && <p className="mute small">{sub}</p>}</div>{playAll && <button className="btn sm solid" onClick={() => playNow(tracks, 0, name)}><Icon n="play" solid size={16} />Play mix</button>}</div>
      <div className="cards snap">
        {tracks.slice(0, 12).map((t, i) => (
          <button key={t.id + i} className="card" style={{ ['--i' as any]: Math.min(i, 8) }} onClick={() => playNow(tracks, i, name)} onContextMenu={(e) => openMenu(t, -1, 'search', e)}>
            <div className="art"><img src={t.thumb} alt="" loading="lazy" decoding="async" /><span className="pb"><Icon n="play" solid size={20} /></span></div>
            <b>{t.title}</b><span>{t.artist}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const { queue, track, playing, lists, go, toggle, qLoaded, listsReady, openMenu, idx } = useApp();
  const router = useRouter();
  useTitle('Vibe Hai');
  const [extra, setExtra] = useState<Extra>(null); const [xLoad, setXLoad] = useState(true);
  useEffect(() => { let live = true; api('/api/home').then((d) => { if (live) { setExtra(d?.error ? null : d); setXLoad(false); } }); return () => { live = false; }; }, []);
  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const search = (c: string) => {
    window.dispatchEvent(new CustomEvent('vh:recent', { detail: { q: c + ' songs' } }));
    router.push('/search?q=' + encodeURIComponent(c + ' songs'));
  };
  return (
    <>
      <div className="pl-top plain home">
      <h1 className="title hero-title">{hello}</h1>
      <div className="chips">{CATS.map((c) => <button key={c} className="chip" onClick={() => search(c)}>{c}</button>)}</div>

      {track && (
        <section className="cont" aria-label="Continue" onContextMenu={(e) => openMenu(track, idx, 'search', e)}>
          <img src={track.thumb} alt="" width={112} height={112} />
          <div className="cont-t"><span className="kicker">Continue</span><h2>{track.title}</h2><p>{track.artist}</p></div>
          <button className="playbig" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={26} /></button>
        </section>
      )}

      {!listsReady ? <SkelQuick n={4} /> : <div className="quick">
        <Link href="/liked"><span className="cv liked"><Icon n="heart" solid size={22} /></span><b>Liked Songs</b></Link>
        {lists.slice(0, 7).map((p: any) => (
          <Link key={p.id} href={'/playlist/' + p.id} prefetch={false}><Cover p={p} size={22} /><b>{p.name}</b></Link>
        ))}
      </div>}
      </div>

      {!qLoaded ? (
        <section aria-busy="true"><span className="vh" role="status">Loading your queue</span><i className="sk h2-sk" /><SkelCards n={6} snap /></section>
      ) : queue.length > 0 ? (
        <section>
          <h2 className="sec">Jump back in</h2>
          <div className="cards snap">
            {queue.map((t: any, i: number) => ({ t, i })).filter((x: any) => !x.t.auto).slice(0, 10).map(({ t, i }: any) => (
              <button key={t.id + i} className="card" style={{ ['--i' as any]: Math.min(i, 8) }} onClick={() => go(i)} onContextMenu={(e) => openMenu(t, i, 'queue', e)}>
                <div className="art"><img src={t.thumb} alt="" loading="lazy" decoding="async" /><span className="pb"><Icon n="play" solid size={20} /></span></div>
                <b>{t.title}</b><span>{t.artist}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <Empty title="Search for a song to start your first queue" body="Type in the search bar and songs appear as you type. Play one song and the queue fills itself with songs you will like." href="/search" action="Browse" />
      )}

      {xLoad && qLoaded && <section aria-busy="true"><i className="sk h2-sk" /><SkelCards n={6} snap /></section>}
      {extra && <>
        <Shelf title="Recently played" tracks={extra.recent || []} name="Recently played" />
        {extra.because && <Shelf title={`Because you liked ${extra.because.seed.title}`} sub={extra.because.seed.artist} tracks={extra.because.tracks} name={`Because you liked ${extra.because.seed.title}`} />}
        <Shelf title="Your daily mix" sub="Fresh songs picked from your likes and listening. Changes every day." tracks={extra.daily || []} name="Your daily mix" playAll />
      </>}
    </>
  );
}