'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { Empty } from '@/components/TrackRow';
import { useApp, CATS, coverOf } from '@/components/AppProvider';

export default function HomePage() {
  const { lists, queue, track, playing, go, toggle, submit, mob } = useApp();

  useEffect(() => {
    document.title = 'Vibe Hai';
  }, []);

  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const jumpBack = queue.map((t, i) => ({ t, i })).filter((x) => !x.t.auto).slice(0, 10);

  return (
    <>
      <h1 className="title">{hello}</h1>
      <div className="chips">
        {CATS.map((c) => (
          <button key={c} className="chip" onClick={() => submit(c + ' songs')}>
            {c}
          </button>
        ))}
      </div>

      {track && (
        <div className="continue-card">
          <img src={track.thumb} alt="" width={84} height={84} />
          <div className="info">
            <span className="kicker">Continue listening</span>
            <b>{track.title}</b>
            <span>{track.artist}</span>
          </div>
          <button className="playbig" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
            <Icon n={playing ? 'pause' : 'play'} solid size={24} />
          </button>
        </div>
      )}

      <div className="quick">
        <Link href="/liked">
          <span className="cv liked"><Icon n="heart" solid size={22} /></span>
          <b>Liked Songs</b>
        </Link>
        {lists.slice(0, 7).map((p) => (
          <Link key={p.id} href={`/playlist/${p.id}`} prefetch={false}>
            <span className="cv" style={coverOf(p) ? { backgroundImage: `url("${coverOf(p)}")` } : undefined}>
              {!coverOf(p) && <Icon n="note" size={22} />}
            </span>
            <b>{p.name}</b>
          </Link>
        ))}
      </div>

      {jumpBack.length > 0 ? (
        <section>
          <h2 className="sec">Jump back in</h2>
          <div className={'cards' + (mob ? ' hscroll' : '')}>
            {jumpBack.map(({ t, i }) => (
              <button key={t.id + i} className="card" style={{ ['--i' as any]: Math.min(i, 8) }} onClick={() => go(i)}>
                <div className="art">
                  <img src={t.thumb} alt="" loading="lazy" decoding="async" />
                  <span className="pb"><Icon n="play" solid size={20} /></span>
                </div>
                <b>{t.title}</b>
                <span>{t.artist}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <Empty
          title="Start with a song"
          body="Search for a song to start your first queue. Play one song and the queue fills itself with songs you will like."
          cta={{ label: 'Search', href: '/search' }}
        />
      )}
    </>
  );
}
