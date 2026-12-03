'use client';
import { useParams, useRouter } from 'next/navigation';
import { useApp, useTitle } from '@/components/AppProvider';
import { Empty, SkelRows } from '@/components/Rows';
import { EditorPage } from '@/components/Views';
import { usePlaylist } from '@/components/usePlaylist';

export default function EditPlaylist() {
  const id = +(useParams().id as string);
  const router = useRouter();
  const { loadLists } = useApp();
  const { pl, missing, loading } = usePlaylist(id);
  useTitle(pl ? `Edit ${pl.name} · Vibe Hai` : 'Edit playlist · Vibe Hai');
  if (loading) return <SkelRows n={3} label="Loading" />;
  if (missing || !pl) return <Empty title="Playlist not found" body="It may have been deleted." href="/library" action="Your Library" />;
  return <EditorPage heading="Edit details" init={{ id, name: pl.name, cover: pl.cover }} close={() => router.back()} saved={() => { loadLists(); router.replace('/playlist/' + id); }} />;
}
