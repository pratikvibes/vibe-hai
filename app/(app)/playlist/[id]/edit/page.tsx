'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { EditorFields } from '@/components/Views';
import { Empty } from '@/components/TrackRow';
import { useApp } from '@/components/AppProvider';

export default function EditPlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { open, openList, loadLists } = useApp();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    openList(Number(id)).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, openList]);

  useEffect(() => {
    document.title = open && !open.error ? `Edit ${open.name} · Vibe Hai` : 'Edit playlist · Vibe Hai';
  }, [open]);

  if (loading && !open) return <p className="mute pad">Loading...</p>;
  if (!open || open.error) return <Empty title="Playlist not found" body="It may have been deleted." cta={{ label: 'Your Library', href: '/library' }} />;

  return (
    <>
      <button className="back" onClick={() => router.back()}><Icon n="back" size={16} />{open.name}</button>
      <h1 className="title">Edit {open.name}</h1>
      <div className="set" style={{ maxWidth: 480 }}>
        <div className="set-card">
          <EditorFields
            asPage
            init={{ id: open.id, name: open.name, cover: open.cover }}
            close={() => router.back()}
            saved={() => {
              loadLists();
              router.replace(`/playlist/${open.id}`);
            }}
          />
        </div>
      </div>
    </>
  );
}
