'use client';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';
import { Empty, OwnerRow, Row, THead, countOf } from '@/components/Rows';
import { SkelHero, SkelRows } from '@/components/Skeletons';
import { total } from '@/lib/types';

export default function Liked() {
  const { likes, playNow, setShuffle, likesReady, openPlaylistDownload } = useApp();
  useTitle('Liked Songs · Vibe Hai');
  if (!likesReady) return <><SkelHero /><SkelRows n={8} label="Loading liked songs" /></>;
  return (
    <>
      <div className="hero liked-hero">
        <span className="cv liked big"><Icon n="heart" solid size={72} /></span>
        <div className="hero-t"><span className="kicker">Playlist</span><h1 className="title">Liked Songs</h1><OwnerRow extra={<>{countOf(likes.length)}{likes.length ? `, ${total(likes)}` : ''}</>} /></div>
      </div>
      <div className="action-row">
        <button className="playbig" disabled={!likes.length} onClick={() => playNow(likes, 0, 'Liked Songs', true)} aria-label="Play all"><Icon n="play" solid size={26} /></button>
        <button className="ib lg" disabled={!likes.length} onClick={() => { setShuffle(true); playNow(likes, Math.floor(Math.random() * likes.length), 'Liked Songs', true); }} aria-label="Shuffle play"><Icon n="shuffle" size={26} /></button>
        <button className="ib lg dl-pl-btn" disabled={!likes.length} onClick={() => openPlaylistDownload('Liked Songs', likes)} aria-label="Download Liked Songs as MP3" title="Download Liked Songs (MP3 / ZIP)"><Icon n="mp3" size={24} /></button>
      </div>
      {!likes.length && <Empty title="No likes yet" body="Tap + on any song and it will wait for you here." href="/search" action="Search" />}
      {likes.length > 0 && <><THead dated />{likes.map((t: any, i: number) => <Row key={t.id} t={t} i={i} ctx="liked" dated onPlay={() => playNow(likes, i, 'Liked Songs', true)} />)}</>}
    </>
  );
}
