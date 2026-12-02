'use client';
import { useEffect } from 'react';
import { QueuePanel } from '@/components/Panels';
import { useApp } from '@/components/AppProvider';
import type { T } from '@/lib/types';

export default function QueuePage() {
  const { queue, idx, playing, autoBusy, ctxName, go, move, removeQ, clearQ, setMenu } = useApp();

  useEffect(() => {
    document.title = 'Queue · Vibe Hai';
  }, []);

  return (
    <>
      <h1 className="title">Queue</h1>
      <QueuePanel
        queue={queue}
        idx={idx}
        playing={playing}
        loading={autoBusy}
        ctxName={ctxName}
        onGo={go}
        onMove={move}
        onRemove={removeQ}
        onClear={clearQ}
        onMore={(t: T, i: number) => setMenu({ t, i, ctx: 'queue' })}
      />
    </>
  );
}
