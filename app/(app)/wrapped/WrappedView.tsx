'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTitle } from '@/components/AppProvider';
import { Empty } from '@/components/Rows';
import { Stats } from '@/components/Views';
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
      {!stats && <div className="cells" aria-busy="true"><span className="vh" role="status">Counting</span>{[0, 1, 2, 3].map((i) => <div className="cell" key={i}><i className="sk l3" /><i className="sk l2" /></div>)}</div>}
      {stats && (stats.plays
        ? <Stats stats={stats} />
        : <Empty title="No plays yet" body="A song counts after 30 seconds of listening. Play a few and come back." href="/search" action="Search" />)}
    </>
  );
}
