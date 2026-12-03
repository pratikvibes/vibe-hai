'use client';
import { useApp, useTitle } from '@/components/AppProvider';
import { QueuePanel } from '@/components/Panels';
import { SkelRows } from '@/components/Skeletons';
import type { T } from '@/lib/types';

export default function QueuePage() {
  const { queue, idx, playing, autoBusy, ctxName, go, move, removeQ, clearQ, openMenu, qLoaded } = useApp();
  useTitle('Queue · Vibe Hai');
  return (
    <>
      <h1 className="title">Queue</h1>
      {!qLoaded ? <SkelRows n={6} label="Loading your queue" /> : <QueuePanel queue={queue} idx={idx} playing={playing} loading={autoBusy} ctxName={ctxName} onGo={go} onMove={move} onRemove={removeQ} onClear={clearQ} onMore={(t: T, i: number, e?: any) => openMenu(t, i, 'queue', e)} />}
    </>
  );
}
