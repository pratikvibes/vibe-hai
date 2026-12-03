'use client';
import { useApp, useTitle } from '@/components/AppProvider';
import { LyricsPanel } from '@/components/Panels';

export default function LyricsPage() {
  const { track, lyr, cur, offset, setOffset, seekTo } = useApp();
  useTitle('Lyrics · Vibe Hai');
  return (
    <>
      <h1 className="title">Lyrics</h1>
      <LyricsPanel track={track} lyr={lyr} cur={cur} offset={offset} setOffset={setOffset} onSeek={seekTo} />
    </>
  );
}
