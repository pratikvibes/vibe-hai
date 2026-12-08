'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '@/components/Icon';
import { DlIconBtn } from '@/components/DownloadCenter';
import { useApp, useTitle } from '@/components/AppProvider';
import { CATS, Empty, Row, SkelRows, THead } from '@/components/Rows';
import { api, fmt, type T } from '@/lib/types';
import { PeopleResults } from '@/components/People';

type Recent = { k: 't'; t: T } | { k: 'q'; q: string };

export default function SearchView() {
  const sp = useSearchParams(); const router = useRouter();
  const text = (sp.get('q') || '').trim();
  const { q, setQ, playNow, online, mob, openMenu, openDownload, dlState } = useApp();
  const [results, setResults] = useState<T[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [retry, setRetry] = useState(0);
  const [recents, setRecents] = useState<Recent[]>([]);
  const [mode, setMode] = useState<'songs' | 'people'>(() => (text.startsWith('@') ? 'people' : 'songs'));
  useEffect(() => {
    if (text.startsWith('@')) { setMode('people'); return; }
    try { if (sessionStorage.getItem('vh_smode') === 'people') setMode('people'); } catch {}
  }, [text]);
  const pick = (m: 'songs' | 'people') => { setMode(m); try { sessionStorage.setItem('vh_smode', m); } catch {} };
  const Modes = (
    <div className="chips" role="tablist" aria-label="Search in">
      <button role="tab" aria-selected={mode === 'songs'} className={'chip' + (mode === 'songs' ? ' on' : '')} onClick={() => pick('songs')}>Songs</button>
      <button role="tab" aria-selected={mode === 'people'} className={'chip' + (mode === 'people' ? ' on' : '')} onClick={() => pick('people')}>People</button>
    </div>
  );
  const seq = useRef(0), prevQ = useRef('');
  useTitle(text ? `${text} · Search · Vibe Hai` : 'Search · Vibe Hai');

  const readRecents = () => { try { setRecents(JSON.parse(localStorage.getItem('vh_recent') || '[]')); } catch {} };
  useEffect(readRecents, []);
  const recent = (detail: any) => { window.dispatchEvent(new CustomEvent('vh:recent', { detail })); readRecents(); };

  useEffect(() => { if (text) setQ(text); }, [text]); // eslint-disable-line
  useEffect(() => { // clearing the box returns to browse mode without leaving the page
    if (prevQ.current !== '' && q === '' && text) router.replace('/search');
    prevQ.current = q;
  }, [q]); // eslint-disable-line

  useEffect(() => { // results (one quiet retry, sequence-guarded)
    if (!text || mode === 'people') { setResults([]); setBusy(false); setErr(''); return; }
    const my = ++seq.current; setBusy(true); setErr(''); setResults([]); // old results out, skeleton in
    (async () => {
      let d = await api('/api/search?q=' + encodeURIComponent(text));
      if (d.error && my === seq.current) d = await api('/api/search?q=' + encodeURIComponent(text));
      if (my !== seq.current) return;
      setBusy(false);
      if (d.error) setErr('Search failed. Try again.'); else setResults(d.tracks || []);
    })();
  }, [text, retry, mode]);

  const label = `Search "${text}"`;
  const top = results[0];

  if (mode === 'people') {
    return (
      <>
        <h1 className="title">{text ? <>People for &ldquo;{text}&rdquo;</> : 'Search'}</h1>
        {Modes}
        <PeopleResults text={text} />
      </>
    );
  }

  if (!text) {
    return (
      <>
        <h1 className="title">Search</h1>
        {Modes}
        {!online && <p className="mute pad">You&apos;re offline. Showing recent searches.</p>}
        {recents.length > 0 && (
          <section>
            <div className="sec-row"><h2 className="sec">Recent searches</h2><button className="qclear" onClick={() => recent({ clear: true })}>Clear recent searches</button></div>
            <div className="rlist">
              {recents.map((r) => (
                <div className="rrow" key={r.k === 't' ? 't' + r.t.id : 'q' + r.q} onContextMenu={(e) => { if (r.k === 't') openMenu(r.t, 0, 'search', e); }}>
                  <button className="rmain" onClick={() => (r.k === 'q' ? router.push('/search?q=' + encodeURIComponent(r.q)) : playNow([r.t], 0, 'Search'))}>
                    {r.k === 't' ? <img src={r.t.thumb} alt="" loading="lazy" /> : <span className="sq"><Icon n="search" size={20} /></span>}
                    <span className="info"><b>{r.k === 't' ? r.t.title : r.q}</b><span>{r.k === 't' ? `Song \u00b7 ${r.t.artist}` : 'Search'}</span></span>
                  </button>
                  <button className="ib" onClick={() => recent({ remove: r.k === 'q' ? r.q : r.t.id })} aria-label="Remove from recent searches"><Icon n="x" size={16} /></button>
                </div>
              ))}
            </div>
          </section>
        )}
        <section>
          <h2 className="sec">Browse all</h2>
          <div className="tiles">
            {CATS.map((c, i) => (
              <button key={c} className="tile" style={{ ['--i' as any]: i }} onClick={() => { recent({ q: c + ' songs' }); router.push('/search?q=' + encodeURIComponent(c + ' songs')); }}><b>{c}</b><Icon n="note" size={28} /></button>
            ))}
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <h1 className="title">Results for &ldquo;{text}&rdquo;</h1>
      {Modes}
      <p className="mute small count" aria-live="polite">{busy ? 'Searching...' : err ? '' : `${results.length} ${results.length === 1 ? 'song' : 'songs'}`}</p>
      {busy && <SkelRows n={8} label="Searching" />}
      {err && !busy && (
        <div className="empty"><div><h3>{err}</h3><p>{online ? 'The search service did not answer.' : "You're offline."}</p><button className="btn solid sm" onClick={() => setRetry((n) => n + 1)}>Retry</button></div></div>
      )}
      {!busy && !err && !results.length && <Empty title={`No matches for \u201c${text}\u201d`} body="Try the artist name or fewer words." />}
      {!mob && top && !err && (
        <section className="topres">
          <h2 className="sec">Top result</h2>
          <div className="tr-card" onContextMenu={(e) => openMenu(top, 0, 'search', e)}>
            <img src={top.thumb} alt="" width={112} height={112} />
            <div className="tr-t"><b>{top.title}</b><span>{top.artist}{top.duration ? ` \u00b7 ${fmt(top.duration)}` : ''}</span></div>
            <div className="tr-act">
              <DlIconBtn track={top} state={dlState ? dlState(top.id) : null} onClick={() => openDownload(top)} size={20} className="ib lg dlbtn" />
              <button className="playbig" onClick={() => playNow([top], 0, label)} aria-label={`Play ${top.title}`}><Icon n="play" solid size={26} /></button>
            </div>
          </div>
        </section>
      )}
      {results.length > 0 && !err && <><h2 className="sec">Songs</h2><THead />{results.map((t, i) => <Row key={t.id} t={t} i={i} ctx="search" onPlay={() => playNow([t], 0, label)} />)}</>}
    </>
  );
}
