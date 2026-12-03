'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTitle } from '@/components/AppProvider';
import { Empty } from '@/components/Rows';
import { Stats } from '@/components/Views';
import { SkelStats } from '@/components/Skeletons';
import { api } from '@/lib/types';

const RANGES = ['month', 'year', 'all'];

export default function WrappedView() {
  const sp = useSearchParams(); const router = useRouter();
  const r = sp.get('range'); const range = r && RANGES.includes(r) ? r : 'all';
  const [stats, setStats] = useState<any>(null);
  useTitle('Your Wrapped · Vibe Hai');
  useEffect(() => { setStats(null); let live = true; api('/api/stats?range=' + range).then((d) => { if (live) setStats(d); }); return () => { live = false; }; }, [range]);
  return (
    <>
      <h1 className="title">Your Wrapped</h1>
      <div className="chips">{RANGES.map((x) => <button key={x} className={'chip' + (range === x ? ' on' : '')} aria-pressed={range === x} onClick={() => router.replace(x === 'all' ? '/wrapped' : '/wrapped?range=' + x)}>{x === 'all' ? 'All time' : 'Last ' + x}</button>)}</div>
      {!stats && <SkelStats />}
      {stats && (stats.plays
        ? <Stats stats={stats} />
        : <Empty title="No plays yet" body="A song counts after 30 seconds of listening. Play a few and come back." href="/search" action="Search" />)}
    </>
  );
}
