'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '@/components/Icon';
import { Empty, RowsSkeleton, TrackHead, TrackRow } from '@/components/TrackRow';
import { CATS, useApp } from '@/components/AppProvider';
import { api, type T } from '@/lib/types';

function SearchInner() {
  const router = useRouter();
  const params = useSearchParams();
  const query = (params.get('q') || '').trim();
  const { setQ, setPq, submit, playNow, recents, saveRecents, sameR, pickItem, offline, mob } = useApp();

  const [results, setResults] = useState<T[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [localQ, setLocalQ] = useState(query);
  const seq = useRef(0);

  useEffect(() => {
    setLocalQ(query);
    setQ(query);
    setPq(query);
    document.title = query ? `${query} · Search · Vibe Hai` : 'Search · Vibe Hai';
  }, [query, setQ, setPq]);

  const runSearch = async (text: string) => {
    if (!text) {
      setResults([]);
      setBusy(false);
      setErr('');
      return;
    }
    const my = ++seq.current;
    setBusy(true);
    setErr('');
    let d = await api('/api/search?q=' + encodeURIComponent(text));
    if (d.error && my === seq.current) d = await api('/api/search?q=' + encodeURIComponent(text));
    if (my !== seq.current) return;
    setBusy(false);
    if (d.error) {
      setErr('Search failed. Try again.');
      setResults([]);
    } else {
      setResults(d.tracks || []);
    }
  };

  useEffect(() => {
    runSearch(query);
  }, [query]);

  return (
    <>
      {mob && (
        <form
          className={'sbox' + (busy ? ' loading' : '')}
          style={{ marginTop: 12, marginBottom: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            submit(localQ);
          }}
          role="search"
        >
          <button type="button" className="ib bare" onClick={() => router.back()} aria-label="Back"><Icon n="back" size={20} /></button>
          <input
            value={localQ}
            onChange={(e) => {
              setLocalQ(e.target.value);
              if (!e.target.value.trim()) router.replace('/search');
            }}
            placeholder="What do you want to play?"
            aria-label="Search"
            enterKeyHint="search"
          />
          {localQ && (
            <button type="button" className="ib bare" onClick={() => { setLocalQ(''); router.replace('/search'); }} aria-label="Clear">
              <Icon n="x" size={18} />
            </button>
          )}
        </form>
      )}

      {offline && <p className="mute pad">You&apos;re offline. Showing recent searches.</p>}

      {!query ? (
        <>
          <h1 className="title">Search</h1>
          {recents.length > 0 && (
            <section style={{ marginBottom: 28 }}>
              <div className="sec-row">
                <h2 className="sec">Recent searches</h2>
                <button className="btn ghost sm" onClick={() => saveRecents([])}>Clear recent searches</button>
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {recents.map((it) => (
                  <div
                    key={it.k === 't' ? 't' + it.t.id : 'q' + it.q}
                    className="sdrop-i"
                    onClick={() => pickItem(it)}
                  >
                    {it.k === 't' ? <img src={it.t.thumb} alt="" width={48} height={48} loading="lazy" /> : <span className="sq"><Icon n="search" size={20} /></span>}
                    <div className="info">
                      {it.k === 't' ? <><b>{it.t.title}</b><span>Song &middot; {it.t.artist}</span></> : <><b>{it.q}</b><span>Search</span></>}
                    </div>
                    <button
                      type="button"
                      className="ib"
                      style={{ opacity: 1 }}
                      onClick={(e) => { e.stopPropagation(); saveRecents(recents.filter((x) => !sameR(x, it))); }}
                      aria-label="Remove from recent searches"
                    >
                      <Icon n="x" size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section>
            <h2 className="sec">Browse all</h2>
            <div className="cat-grid">
              {CATS.map((c) => (
                <button key={c} className="cat-tile" onClick={() => submit(c + ' songs')}>
                  <span>{c}</span>
                  <Icon n="right" size={18} />
                </button>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          <div className="sec-row">
            <h1 className="title" style={{ marginBottom: 8 }}>Results for &ldquo;{query}&rdquo;</h1>
            {!busy && results.length > 0 && (
              <span className="mute small" aria-live="polite">{results.length} {results.length === 1 ? 'song' : 'songs'}</span>
            )}
          </div>

          {busy && (
            <>
              <span className="sr-only" aria-live="polite" style={{ position: 'absolute', left: -9999 }}>Searching...</span>
              <RowsSkeleton count={8} />
            </>
          )}

          {!busy && err && (
            <Empty
              title="Search failed"
              body={err}
              cta={{ label: 'Retry', onClick: () => runSearch(query) }}
            />
          )}

          {!busy && !err && !results.length && (
            <>
              <Empty
                title={`No matches for "${query}"`}
                body="Try the artist name or fewer words."
              />
              <section style={{ marginTop: 28 }}>
                <h2 className="sec">Browse all</h2>
                <div className="cat-grid">
                  {CATS.map((c) => (
                    <button key={c} className="cat-tile" onClick={() => submit(c + ' songs')}>
                      <span>{c}</span>
                      <Icon n="right" size={18} />
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}

          {!busy && !err && results.length > 0 && (
            <>
              <button className="top-result" onClick={() => playNow([results[0]], 0, `Search "${query}"`)}>
                <img src={results[0].thumb} alt="" width={96} height={96} />
                <div className="info">
                  <span className="kicker">Top result</span>
                  <b>{results[0].title}</b>
                  <span>{results[0].artist}</span>
                </div>
                <span className="playbig" aria-hidden="true"><Icon n="play" solid size={24} /></span>
              </button>
              <h2 className="sec">Songs</h2>
              <TrackHead />
              {results.map((t, i) => (
                <TrackRow
                  key={t.id}
                  t={t}
                  i={i}
                  ctx="search"
                  onPlay={() => playNow([t], 0, `Search "${query}"`)}
                />
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<RowsSkeleton count={8} />}>
      <SearchInner />
    </Suspense>
  );
}
