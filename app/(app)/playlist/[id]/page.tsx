'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';
import { Cover, Empty, OwnerRow, Row, SkelHero, SkelRows, THead, countOf } from '@/components/Rows';
import { AddSongs } from '@/components/Views';
import { usePlaylist } from '@/components/usePlaylist';
import { useDominant } from '@/components/useDominant';
import { api, total, MAX_LIST, type T } from '@/lib/types';

export default function PlaylistPage() {
  const id = +(useParams().id as string);
  const router = useRouter();
  const { playNow, setShuffle, setLm, editList, loadLists, openList, say, mob } = useApp();
  const { pl, missing, loading } = usePlaylist(id);
  useTitle(pl ? `${pl.name} · Vibe Hai` : 'Playlist · Vibe Hai');
  const hue = useDominant(pl ? pl.cover || pl.tracks[0]?.thumb : null); // header colour from the playlist picture

  if (loading) return <><SkelHero /><SkelRows n={8} label="Loading playlist" /></>;
  if (missing || !pl) {
    return (
      <div className="notfound">
        <Empty title="Playlist not found" body="It may have been deleted." href="/library" action="Your Library" />
      </div>
    );
  }
  const n = pl.tracks.length, full = n >= MAX_LIST;
  const cover = pl.cover || pl.tracks[0]?.thumb;
  const add = () => (mob ? router.push(`/playlist/${id}/add`) : document.getElementById('add-songs')?.scrollIntoView({ behavior: 'smooth' }));
  return (
    <>
      <Link className="back" href="/library"><Icon n="left" size={18} />Your Library</Link>
      <div className={'pl-top' + (hue ? ' tinted' : hue === null ? ' plain' : '')} style={hue ? ({ ['--hc' as any]: hue } as any) : undefined}>
      <div className="hero">
        <Cover p={{ cover }} size={64} big />
        <div className="hero-t">
          <span className="kicker">Private Playlist</span>
          <h1 className="title">{pl.name}</h1>
          <OwnerRow extra={<>{countOf(n)}{n ? `, ${total(pl.tracks)}` : ''} &middot; <span className={full ? 'warn' : ''}>{n} / {MAX_LIST}</span>{full && <span className="warn"> &middot; Playlist is full</span>}</>} />
        </div>
      </div>
      <div className="action-row">
        <button className="playbig" disabled={!n} onClick={() => playNow(pl.tracks, 0, pl.name, true)} aria-label="Play all"><Icon n="play" solid size={26} /></button>
        <button className="ib lg" disabled={!n} onClick={() => { setShuffle(true); playNow(pl.tracks, Math.floor(Math.random() * n), pl.name, true); }} aria-label="Shuffle play"><Icon n="shuffle" size={26} /></button>
        <button className="ib lg" onClick={() => setLm(true)} aria-label="Playlist options"><Icon n="more" size={26} /></button>
      </div>
      <div className="pills">
        <button className="pill" onClick={add}><Icon n="plus" size={16} />Add</button>
        <button className="pill" onClick={() => editList(pl)}><Icon n="edit" size={16} />Name &amp; details</button>
      </div>
      </div>
      {n > 0 && <><THead dated />{pl.tracks.map((t: T, i: number) => <Row key={t.row} t={t} i={i} ctx="list" dated onPlay={() => playNow(pl.tracks, i, pl.name, true)} />)}</>}
      {!n && <p className="mute pad">{mob ? 'This playlist is empty. Tap Add to find songs.' : 'This playlist is empty. Search below to add songs.'}</p>}
      {!mob && <AddSongs playlistId={id} full={full} have={new Set(pl.tracks.map((t: T) => t.id))}
        onAdd={async (t) => { const d = await api(`/api/playlists/${id}/tracks`, 'POST', t); if (d.error) return say(d.error); say('Added to playlist'); loadLists(); openList(id); }} />}
    </>
  );
}
