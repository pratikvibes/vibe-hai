'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import SharePanel from '@/components/SharePanel';
import { coverUrl, gradientRgb } from '@/lib/cover';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';
import { Cover, Empty, OwnerRow, Row, SkelHero, SkelRows, THead, countOf } from '@/components/Rows';
import { AddSongs, Dialog } from '@/components/Views';
import { usePlaylist } from '@/components/usePlaylist';
import { useDominant } from '@/components/useDominant';
import { api, total, MAX_LIST, type T } from '@/lib/types';

export default function PlaylistPage() {
  const id = +(useParams().id as string);
  const router = useRouter();
  const { playNow, setShuffle, setDel, editList, loadLists, openList, say, mob } = useApp();
  const { pl, missing, loading } = usePlaylist(id);
  const [share, setShare] = useState(false); const [menu, setMenu] = useState(false); const [adding, setAdding] = useState(false);
  useTitle(pl ? `${pl.name} · Vibe Hai` : 'Playlist · Vibe Hai');
  const hue0 = useDominant(pl ? coverUrl(pl) : null); // header colour from the playlist picture
  const hue = pl && !coverUrl(pl) ? gradientRgb(pl.id) : hue0; // generated cover: tint from its own gradient

  if (loading) return <><SkelHero /><SkelRows n={8} label="Loading playlist" /></>;
  if (missing || !pl) {
    return (
      <div className="notfound">
        <Empty title="Playlist not found" body="It may have been deleted." href="/library" action="Your Library" />
      </div>
    );
  }
  const n = pl.tracks.length, full = n >= MAX_LIST;
  const role = pl.role as 'owner' | 'collab' | 'viewer', canAdd = role !== 'viewer';
  const kind = role === 'collab' || pl.collabs?.length ? 'Collaborative Playlist' : pl.is_public ? 'Public Playlist' : 'Private Playlist';
  const toggleSave = async () => { const d = await api(`/api/playlists/${id}/save`, pl.saved ? 'DELETE' : 'POST'); if (d.error) return say(d.error); say(pl.saved ? 'Removed from your library' : 'Saved to your library'); loadLists(); openList(id); };
  const add = () => (mob ? router.push(`/playlist/${id}/add`) : setAdding(true));
  return (
    <>
      <Link className="back" href="/library"><Icon n="left" size={18} />Your Library</Link>
      <div className={'pl-top' + (hue ? ' tinted' : hue === null ? ' plain' : '')} style={hue ? ({ ['--hc' as any]: hue } as any) : undefined}>
      <div className="hero">
        <Cover p={pl} size={64} big />
        <div className="hero-t">
          <span className="kicker">{kind}</span>
          <h1 className="title">{pl.name}</h1>
          <OwnerRow owner={pl.owner} extra={<>{countOf(n)}{n ? `, ${total(pl.tracks)}` : ''} &middot; <span className={full ? 'warn' : ''}>{n} / {MAX_LIST}</span>{full && <span className="warn"> &middot; Playlist is full</span>}</>} />
        </div>
      </div>
      <div className="action-row">
        <button className="playbig" disabled={!n} onClick={() => playNow(pl.tracks, 0, pl.name, true)} aria-label="Play all"><Icon n="play" solid size={26} /></button>
        <button className="ib lg" disabled={!n} onClick={() => { setShuffle(true); playNow(pl.tracks, Math.floor(Math.random() * n), pl.name, true); }} aria-label="Shuffle play"><Icon n="shuffle" size={26} /></button>
        {role !== 'viewer' && <button className="ib lg" onClick={() => setMenu(true)} aria-label="Playlist options" aria-haspopup="menu"><Icon n="more" size={26} /></button>}
        {role === 'viewer' && <button className={'btn sm' + (pl.saved ? '' : ' solid')} onClick={toggleSave} aria-pressed={!!pl.saved}><Icon n={pl.saved ? 'check' : 'plus'} size={16} />{pl.saved ? 'Saved' : 'Save to library'}</button>}
      </div>
      <div className="pills">
        {canAdd && <button className="pill" onClick={add}><Icon n="plus" size={16} />Add</button>}
      </div>
      </div>
      {share && <SharePanel pl={pl} onClose={() => setShare(false)} />}
      {adding && (
        <Dialog onClose={() => setAdding(false)} title="Add songs" wide>
          <h3 className="dlg-title">Add songs to &ldquo;{pl.name}&rdquo;</h3>
          <AddSongs compact playlistId={id} full={full} have={new Set(pl.tracks.map((t: T) => t.id))}
            onAdd={async (t) => { const d = await api(`/api/playlists/${id}/tracks`, 'POST', t); if (d.error) return say(d.error); say('Added to playlist'); loadLists(); openList(id); }} />
        </Dialog>
      )}
      {menu && (
        <Dialog onClose={() => setMenu(false)} title="Playlist options">
          <div className="dd-head"><Cover p={pl} size={20} /><div><b>{pl.name}</b><span>{kind}</span></div></div>
          <div className="dlg-list pro" role="menu">
            {canAdd && <button role="menuitem" onClick={() => { setMenu(false); add(); }}><Icon n="plus" size={18} />Add songs</button>}
            {role === 'owner' && <button role="menuitem" onClick={() => { setMenu(false); editList(pl); }}><Icon n="edit" size={18} />Name &amp; details</button>}
            <button role="menuitem" onClick={() => { setMenu(false); setShare(true); }}><Icon n={pl.is_public ? 'eye' : 'lock'} size={18} />{role === 'owner' ? 'Share & visibility' : 'Collaborators'}<small>{pl.is_public ? 'Public' : 'Private'}</small></button>
            {role === 'owner' && <><i className="dd-sep" /><button role="menuitem" className="danger" onClick={() => { setMenu(false); setDel(pl); }}><Icon n="trash" size={18} />Delete playlist</button></>}
          </div>
        </Dialog>
      )}
      {n > 0 && <><THead dated />{pl.tracks.map((t: T, i: number) => <Row key={t.row} t={t} i={i} ctx="list" dated onPlay={() => playNow(pl.tracks, i, pl.name, true)} />)}</>}
      {!n && <p className="mute pad">{!canAdd ? 'This playlist is empty.' : 'This playlist is empty. Tap Add to find songs.'}</p>}
    </>
  );
}
