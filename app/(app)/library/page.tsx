'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { Empty } from '@/components/TrackRow';
import { useApp, coverOf } from '@/components/AppProvider';
import { total, totalSecs } from '@/lib/types';

export default function LibraryPage() {
  const router = useRouter();
  const { likes, lists, setEdit, mob } = useApp();
  const [libF, setLibF] = useState<'' | 'lists' | 'liked'>('');

  useEffect(() => {
    document.title = 'Your Library · Vibe Hai';
  }, []);

  const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;
  const newPlaylist = () => {
    if (mob) router.push('/playlist/new');
    else setEdit({ name: '', cover: null });
  };

  return (
    <>
      <h1 className="title">Your Library</h1>
      <div className="bar-actions">
        <span className="mute">{lists.length} {lists.length === 1 ? 'playlist' : 'playlists'}</span>
        <button className="btn solid sm" onClick={newPlaylist}><Icon n="plus" size={16} />New playlist</button>
      </div>

      <div className="chips" style={{ marginBottom: 20 }}>
        <button className={'chip' + (libF === 'lists' ? ' on' : '')} onClick={() => setLibF(libF === 'lists' ? '' : 'lists')}>Playlists</button>
        <button className={'chip' + (libF === 'liked' ? ' on' : '')} onClick={() => setLibF(libF === 'liked' ? '' : 'liked')}>Liked</button>
      </div>

      {!lists.length && libF === 'lists' && (
        <Empty
          title="Make your first playlist"
          body="Give it a name and a cover. A playlist holds up to 500 songs."
          cta={{ label: 'Create playlist', onClick: newPlaylist }}
        />
      )}

      <div className="cards">
        {libF !== 'lists' && (
          <Link className="card" href="/liked">
            <div className="art">
              <span className="cv liked big"><Icon n="heart" solid size={56} /></span>
              <span className="pb"><Icon n="play" solid size={20} /></span>
            </div>
            <b>Liked Songs</b>
            <span>{countOf(likes.length)}{likes.length ? ` \u00b7 ${total(likes)}` : ''}</span>
          </Link>
        )}
        {libF !== 'liked' && lists.map((p, i) => (
          <Link key={p.id} href={`/playlist/${p.id}`} prefetch={false} className="card" style={{ ['--i' as any]: Math.min(i, 8) }}>
            <div className="art">
              <div className="cv big" style={coverOf(p) ? { backgroundImage: `url("${coverOf(p)}")` } : undefined}>
                {!coverOf(p) && <Icon n="note" size={56} />}
              </div>
              <span className="pb"><Icon n="play" solid size={20} /></span>
            </div>
            <b>{p.name}</b>
            <span>{countOf(p.count)}{p.secs ? ` \u00b7 ${totalSecs(p.secs)}` : ''}</span>
          </Link>
        ))}
        {mob && libF !== 'liked' && (
          <button className="card card-dash" onClick={newPlaylist}>
            <Icon n="plus" size={28} />
            <span>New playlist</span>
          </button>
        )}
      </div>
    </>
  );
}
