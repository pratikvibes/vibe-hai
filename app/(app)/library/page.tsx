'use client';
import Link from 'next/link';
import { useState } from 'react';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';
import { Cover, Empty, countOf } from '@/components/Rows';
import { SkelCards } from '@/components/Skeletons';
import { total, totalSecs } from '@/lib/types';

export default function Library() {
  const { lists, likes, newList, listsReady, likesReady } = useApp();
  const [f, setF] = useState<'' | 'lists' | 'liked'>('');
  useTitle('Your Library · Vibe Hai');
  return (
    <>
      <h1 className="title">Your Library</h1>
      <div className="bar-actions">
        <span className="mute">{listsReady ? `${lists.length} ${lists.length === 1 ? 'playlist' : 'playlists'}` : <i className="sk l2 inline-sk" aria-hidden="true" />}</span>
        <button className="btn solid sm" onClick={newList}><Icon n="plus" size={16} />New playlist</button>
      </div>
      <div className="chips">
        <button className={'chip' + (f === 'lists' ? ' on' : '')} onClick={() => setF(f === 'lists' ? '' : 'lists')}>Playlists</button>
        <button className={'chip' + (f === 'liked' ? ' on' : '')} onClick={() => setF(f === 'liked' ? '' : 'liked')}>Liked</button>
      </div>
      {(!listsReady || !likesReady) ? <SkelCards n={8} /> : <>
      {!lists.length && f !== 'liked' && <Empty title="Make your first playlist" body="Give it a name and a cover. A playlist holds up to 500 songs." action="New playlist" onAction={newList} />}
      <div className="cards">
        {f !== 'lists' && (
          <Link className="card" href="/liked">
            <div className="art"><span className="cv liked big"><Icon n="heart" solid size={56} /></span><span className="pb"><Icon n="play" solid size={20} /></span></div>
            <b>Liked Songs</b><span>{countOf(likes.length)}{likes.length ? ` \u00b7 ${total(likes)}` : ''}</span>
          </Link>
        )}
        {f !== 'liked' && lists.map((p: any, i: number) => (
          <Link key={p.id} className="card" href={'/playlist/' + p.id} prefetch={false} style={{ ['--i' as any]: Math.min(i, 14) }}>
            <div className="art"><Cover p={p} size={56} big /><span className="pb"><Icon n="play" solid size={20} /></span></div>
            <b>{p.name}</b><span>{countOf(p.count)}{p.secs ? ` \u00b7 ${totalSecs(p.secs)}` : ''}</span>
          </Link>
        ))}
        {f !== 'liked' && <button className="card newcard" onClick={newList}><div className="art"><span className="cv big dashed"><Icon n="plus" size={40} /></span></div><b>New playlist</b><span>Name it, add a cover</span></button>}
      </div></>}
    </>
  );
}
