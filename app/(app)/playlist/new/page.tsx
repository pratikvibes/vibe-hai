'use client';
import { useRouter } from 'next/navigation';
import { useApp, useTitle } from '@/components/AppProvider';
import { EditorPage } from '@/components/Views';

export default function NewPlaylist() {
  const router = useRouter();
  const { loadLists } = useApp();
  useTitle('New playlist · Vibe Hai');
  return <EditorPage heading="New playlist" init={{ name: '', cover: null }} close={() => router.back()} saved={(r: any) => { loadLists(); router.replace(r?.id ? '/playlist/' + r.id : '/library'); }} />;
}
