'use client';
import { useEffect } from 'react';
import Icon from '@/components/Icon';
import { Empty, TrackHead, TrackRow } from '@/components/TrackRow';
import { useApp } from '@/components/AppProvider';
import { total } from '@/lib/types';

export default function LikedPage() {
  const { user, likes, playNow, setShuffle } = useApp();

  useEffect(() => {
    document.title = 'Liked Songs · Vibe Hai';
  }, []);

  const shown = user.display_name || user.username;
  const initial = (shown || '?')[0].toUpperCase();
  const avImg = user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined;
  const avCls = user.avatar ? ' img' : '';
  const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

  return (
    <>
      <div className="hero liked-hero">
        <span className="cv liked big"><Icon n="heart" solid size={72} /></span>
        <div className="hero-t">
          <span className="kicker">Playlist</span>
          <h1 className="title">Liked Songs</h1>
          <p className="own">
            <span className={'av sm' + avCls} style={avImg}>{!user.avatar && initial}</span>
            <b>{shown}</b> &middot; {countOf(likes.length)}{likes.length ? `, ${total(likes)}` : ''}
          </p>
        </div>
      </div>

      <div className="action-row">
        <button className="playbig" disabled={!likes.length} onClick={() => playNow(likes, 0, 'Liked Songs')} aria-label="Play all">
          <Icon n="play" solid size={26} />
        </button>
        <button
          className="ib lg"
          disabled={!likes.length}
          onClick={() => {
            setShuffle(true);
            playNow(likes, Math.floor(Math.random() * likes.length), 'Liked Songs');
          }}
          aria-label="Shuffle play"
        >
          <Icon n="shuffle" size={26} />
        </button>
      </div>

      {!likes.length ? (
        <Empty
          title="No likes yet"
          body="Tap + on any song and it will wait for you here."
          cta={{ label: 'Search', href: '/search' }}
        />
      ) : (
        <>
          <TrackHead dated />
          {likes.map((t, i) => (
            <TrackRow key={t.id} t={t} i={i} ctx="liked" dated onPlay={() => playNow(likes, i, 'Liked Songs')} />
          ))}
        </>
      )}
    </>
  );
}
