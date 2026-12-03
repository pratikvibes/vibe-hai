'use client';
import { useApp, useTitle } from '@/components/AppProvider';
import { Import } from '@/components/Views';

export default function ImportPage() {
  const { lists, say, loadLists } = useApp();
  useTitle('Import · Vibe Hai');
  return (
    <>
      <h1 className="title">Import from Spotify</h1>
      <Import lists={lists} say={say} reload={loadLists} />
    </>
  );
}
