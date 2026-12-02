'use client';
import { useEffect } from 'react';
import { Import } from '@/components/Views';
import { useApp } from '@/components/AppProvider';

export default function ImportPage() {
  const { lists, say, loadLists } = useApp();

  useEffect(() => {
    document.title = 'Import from Spotify · Vibe Hai';
  }, []);

  return (
    <>
      <h1 className="title">Import from Spotify</h1>
      <Import lists={lists} say={say} reload={loadLists} />
    </>
  );
}
