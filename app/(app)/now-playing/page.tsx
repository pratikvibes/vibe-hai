'use client';
import { useApp, useTitle } from '@/components/AppProvider';

/* The full-screen player itself lives in the shell (so it can slide over any page);
   this route only gives it a URL, a title and working system back. */
export default function NowPlayingPage() {
  const { track } = useApp();
  useTitle(track ? `${track.title} · Vibe Hai` : 'Now playing · Vibe Hai');
  return null;
}
