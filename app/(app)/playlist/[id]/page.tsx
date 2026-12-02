'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { AddSongs } from '@/components/Views';
import { Empty, RowsSkeleton, TrackHead, TrackRow } from '@/components/TrackRow';
import { useApp, coverOf } from '@/components/AppProvider';
import { api, total, MAX_LIST, type T } from '@/lib/types';

export default function PlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, open, openList, setOpen, playNow, setShuffle, setLm, setEdit, loadLists, say, mob } = useApp();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setOpen(null);
    openList(Number(id)).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, openList, setOpen]);

  useEffect(() => {
    document.title = open && !open.error ? `${open.name} · Vibe Hai` : 'Playlist · Vibe Hai';
  }, [open]);

  if (loading && !open) {
    return (
      <div style={{ paddingTop: 24 }}>
        <div className="skel" style={{ height: 180, width: '100%', borderRadius: 16, marginBottom: 20 }} />
        <RowsSkeleton count={8} />
      </div>
    );
  }

  if (!open || open.error) {
    return (
      <Empty
        title="Playlist not found"
        body="It may have been deleted."
        cta={{ label: 'Your Library', href: '/library' }}
      />
    );
  }

  const shown = user.display_name || user.username;
  const initial = (shown || '?')[0].toUpperCase();
  const avImg = user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined;
  const avCls = user.avatar ? ' img' : '';
  const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;
  const heroCover = coverOf(open) || open.tracks[0]?.thumb;
  const isFull = open.tracks.length >= MAX_LIST;

  return (
    <>
      <Link className="back" href="/library"><Icon n="back" size={16} />Your Library</Link>
      <div className="hero">
        <div className="cv big" style={heroCover ? { backgroundImage: `url("${heroCover}")` } : undefined}>
          {!heroCover && <Icon n="note" size={64} />}
        </div>
        <div className="hero-t">
          <span className="kicker">Private Playlist</span>
          <h1 className="title">{open.name}</h1>
          <p className="own">
            <span className={'av sm' + avCls} style={avImg}>{!user.avatar && initial}</span>
            <b>{shown}</b> &middot; {countOf(open.tracks.length)}{open.tracks.length ? `, ${total(open.tracks)}` : ''} &middot;{' '}
            <span className={isFull ? 'cap-warn' : ''}>{open.tracks.length}/{MAX_LIST}{isFull ? ' (Playlist is full)' : ''}</span>
          </p>
        </div>
      </div>

      <div className="action-row">
        <button className="playbig" disabled={!open.tracks.length} onClick={() => playNow(open.tracks, 0, open.name)} aria-label="Play all">
          <Icon n="play" solid size={26} />
        </button>
        <button
          className="ib lg"
          disabled={!open.tracks.length}
          onClick={() => {
            setShuffle(true);
            playNow(open.tracks, Math.floor(Math.random() * open.tracks.length), open.name);
          }}
          aria-label="Shuffle play"
        >
          <Icon n="shuffle" size={26} />
        </button>
        <button className="ib lg" onClick={() => setLm(true)} aria-label="Playlist options">
          <Icon n="more" size={26} />
        </button>
      </div>

      <div className="pills">
        <button
          className="pill"
          onClick={() => {
            if (mob) router.push(`/playlist/${open.id}/add`);
            else document.getElementById('add-songs')?.scrollIntoView({ behavior: 'smooth' });
          }}
        >
          <Icon n="plus" size={16} />Add
        </button>
        <button
          className="pill"
          onClick={() => {
            if (mob) router.push(`/playlist/${open.id}/edit`);
            else setEdit({ id: open.id, name: open.name, cover: open.cover });
          }}
        >
          <Icon n="edit" size={16} />Name &amp; details
        </button>
      </div>

      {open.tracks.length > 0 ? (
        <>
          <TrackHead dated />
          {open.tracks.map((t: T, i: number) => (
            <TrackRow key={t.row} t={t} i={i} ctx="list" dated onPlay={() => playNow(open.tracks, i, open.name)} />
          ))}
        </>
      ) : (
        <p className="mute pad">This playlist is empty. Search below to add songs.</p>
      )}

      {!mob && (
        <AddSongs
          playlistId={open.id}
          full={isFull}
          have={new Set(open.tracks.map((t: T) => t.id))}
          onAdd={async (t) => {
            const d = await api(`/api/playlists/${open.id}/tracks`, 'POST', t);
            if (d.error) return say(d.error);
            say('Added to playlist');
            loadLists();
            openList(open.id);
          }}
        />
      )}
    </>
  );
}
