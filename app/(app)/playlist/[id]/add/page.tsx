'use client';
import { useParams, useRouter } from 'next/navigation';
import { useApp, useTitle } from '@/components/AppProvider';
import { Empty, SkelRows } from '@/components/Rows';
import { AddSongs } from '@/components/Views';
import { usePlaylist } from '@/components/usePlaylist';
import { api, MAX_LIST, type T } from '@/lib/types';

export default function AddToPlaylist() {
  const id = +(useParams().id as string);
  const router = useRouter();
  const { say, loadLists, openList } = useApp();
  const { pl, missing, loading } = usePlaylist(id);
  useTitle(pl ? `Add songs · ${pl.name} · Vibe Hai` : 'Add songs · Vibe Hai');
  if (loading) return <SkelRows n={4} label="Loading" />;
  if (missing || !pl) return <Empty title="Playlist not found" body="It may have been deleted." href="/library" action="Your Library" />;
  const n = pl.tracks.length;
  return (
    <>
      <div className="edbar addbar">
        <span className="pxn">{n}/{MAX_LIST}</span>
        <h1>Add to {pl.name}</h1>
        <button className="btn ghost save" onClick={() => router.replace('/playlist/' + id)}>Done</button>
      </div>
      <AddSongs playlistId={id} full={n >= MAX_LIST} have={new Set(pl.tracks.map((t: T) => t.id))}
        onAdd={async (t) => { const d = await api(`/api/playlists/${id}/tracks`, 'POST', t); if (d.error) return say(d.error); say('Added to playlist'); loadLists(); openList(id); }} />
    </>
  );
}
