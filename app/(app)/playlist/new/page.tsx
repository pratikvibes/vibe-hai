'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { EditorFields } from '@/components/Views';
import { useApp } from '@/components/AppProvider';

export default function NewPlaylistPage() {
  const router = useRouter();
  const { loadLists } = useApp();

  useEffect(() => {
    document.title = 'New playlist · Vibe Hai';
  }, []);

  return (
    <>
      <button className="back" onClick={() => router.back()}><Icon n="back" size={16} />Back</button>
      <h1 className="title">New playlist</h1>
      <div className="set" style={{ maxWidth: 480 }}>
        <div className="set-card">
          <EditorFields
            asPage
            init={{ name: '', cover: null }}
            close={() => router.back()}
            saved={(newId?: number) => {
              loadLists();
              router.replace(newId ? `/playlist/${newId}` : '/library');
            }}
          />
        </div>
      </div>
    </>
  );
}
