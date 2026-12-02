'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Empty } from '@/components/TrackRow';
import { Stats } from '@/components/Views';
import { api } from '@/lib/types';

type Range = 'month' | 'year' | 'all';

const RANGES: { k: Range; label: string }[] = [
  { k: 'month', label: 'This month' },
  { k: 'year', label: 'This year' },
  { k: 'all', label: 'All time' },
];

function WrappedInner() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get('range');
  const range: Range = raw === 'month' || raw === 'year' ? raw : 'all';

  const [stats, setStats] = useState<any>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    document.title = 'Your Wrapped · Vibe Hai';
  }, []);

  useEffect(() => {
    let live = true;
    setBusy(true);
    api('/api/stats?range=' + range)
      .then((d) => {
        if (!live) return;
        setStats(d?.error ? { plays: 0 } : d);
        setBusy(false);
      })
      .catch(() => {
        if (live) {
          setStats({ plays: 0 });
          setBusy(false);
        }
      });
    return () => { live = false; };
  }, [range]);

  const pickRange = (r: Range) => {
    router.replace(r === 'all' ? '/wrapped' : `/wrapped?range=${r}`);
  };

  return (
    <>
      <h1 className="title">Your Wrapped</h1>
      <div className="chips" role="tablist" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            key={r.k}
            role="tab"
            aria-selected={range === r.k}
            className={'chip' + (range === r.k ? ' on' : '')}
            onClick={() => pickRange(r.k)}
          >
            {r.label}
          </button>
        ))}
      </div>

      {busy && (
        <div className="skel-cells" aria-hidden="true">
          <div className="skel skel-cell" />
          <div className="skel skel-cell" />
          <div className="skel skel-cell" />
          <div className="skel skel-cell" />
        </div>
      )}

      {!busy && stats && stats.plays > 0 && <Stats stats={stats} />}

      {!busy && (!stats || !stats.plays) && (
        <Empty
          title="No plays yet"
          body="A song counts after 30 seconds of listening."
          cta={{ label: 'Search', href: '/search' }}
        />
      )}
    </>
  );
}

export default function WrappedPage() {
  return (
    <Suspense
      fallback={
        <>
          <h1 className="title">Your Wrapped</h1>
          <div className="skel-cells" aria-hidden="true">
            <div className="skel skel-cell" />
            <div className="skel skel-cell" />
            <div className="skel skel-cell" />
            <div className="skel skel-cell" />
          </div>
        </>
      }
    >
      <WrappedInner />
    </Suspense>
  );
}
