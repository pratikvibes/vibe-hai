'use client';
import { useEffect } from 'react';
import { LyricsPanel } from '@/components/Panels';
import { useApp } from '@/components/AppProvider';

export default function LyricsPage() {
  const { track, lyr, cur, offset, setOffset, seekTo } = useApp();

  useEffect(() => {
    document.title = track ? `Lyrics · ${track.title} · Vibe Hai` : 'Lyrics · Vibe Hai';
  }, [track]);

  return (
    <>
      <h1 className="title">Lyrics</h1>
      <LyricsPanel
        track={track}
        lyr={lyr}
        cur={cur}
        offset={offset}
        setOffset={setOffset}
        onSeek={seekTo}
      />
    </>
  );
}
