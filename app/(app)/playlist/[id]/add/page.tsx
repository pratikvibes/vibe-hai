'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import Icon from '@/components/Icon';
import { AddSongs } from '@/components/Views';
import { Empty } from '@/components/TrackRow';
import { useApp } from '@/components/AppProvider';
import { api, MAX_LIST, type T } from '@/lib/types';

export default function AddSongsPage() {
  const { id } = useParams<{ id: string }>();
  const { open, openList, loadLists, say } = useApp();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    openList(Number(id)).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, openList]);

  useEffect(() => {
    document.title = open && !open.error ? `Add songs · ${open.name} · Vibe Hai` : 'Add songs · Vibe Hai';
  }, [open]);

  if (loading && !open) return <p className="mute pad">Loading...</p>;
  if (!open || open.error) return <Empty title="Playlist not found" body="It may have been deleted." cta={{ label: 'Your Library', href: '/library' }} />;

  return (
    <>
      <div className="sec-row" style={{ marginTop: 12 }}>
        <Link className="back" style={{ marginTop: 0 }} href={`/playlist/${open.id}`}><Icon n="back" size={16} />Done</Link>
        <span className="mute small">{open.tracks.length}/{MAX_LIST}</span>
      </div>
      <h1 className="title">Add to {open.name}</h1>
      <AddSongs
        playlistId={open.id}
        full={open.tracks.length >= MAX_LIST}
        have={new Set(open.tracks.map((t: T) => t.id))}
        onAdd={async (t) => {
          const d = await api(`/api/playlists/${open.id}/tracks`, 'POST', t);
          if (d.error) return say(d.error);
          say('Added to playlist');
          loadLists();
          openList(open.id);
        }}
      />
    </>
  );
}
