'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon';
import type { Line, Lyr, T } from '@/lib/types';

/* index of the line being sung at time t (binary search) */
export function activeLine(lines: Line[], t: number) {
  let lo = 0, hi = lines.length - 1, a = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= t) { a = m; lo = m + 1; } else hi = m - 1; }
  return a;
}

/* ---------- full synced lyrics ---------- */
export function LyricLines({ lyr, cur, offset, onSeek }: { lyr: Lyr; cur: number; offset: number; onSeek: (s: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(0);
  const lines = lyr?.lines || [];
  const a = useMemo(() => activeLine(lines, cur + offset), [lines, cur, offset]);

  useEffect(() => {
    const el = box.current?.querySelector('[data-a="1"]') as HTMLElement | null;
    if (!el || !box.current || Date.now() - touched.current < 3500) return; // let the user scroll freely for a moment
    box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [a, lines]);

  if (!lyr) return <p className="mute pad">Finding lyrics...</p>;
  if (!lines.length && !lyr.plain) return <p className="mute pad">No lyrics found for this song.</p>;
  if (!lines.length) return <div className="lyr plain"><p>{lyr.plain}</p></div>;
  return (
    <div className="lyr" ref={box} onWheel={() => (touched.current = Date.now())} onTouchMove={() => (touched.current = Date.now())}>
      {lines.map((l, i) => (
        <button key={i} data-a={i === a ? 1 : 0} className={i === a ? 'a' : i < a ? 'p' : ''} onClick={() => onSeek(Math.max(0, l.t - offset))}>{l.s || '\u266a'}</button>
      ))}
    </div>
  );
}

/* ---------- small lyrics card for the Now playing panel ---------- */
function Preview({ lyr, cur, offset, onOpen }: { lyr: Lyr; cur: number; offset: number; onOpen: () => void }) {
  const lines = lyr?.lines || [];
  const a = activeLine(lines, cur + offset);
  let body: any;
  if (!lyr) body = <p className="lp-note">Finding lyrics...</p>;
  else if (!lines.length && !lyr.plain) body = <p className="lp-note">No lyrics for this song.</p>;
  else if (!lines.length) body = <p className="lp-plain">{lyr.plain!.split('\n').slice(0, 6).join('\n')}</p>;
  else {
    const from = Math.max(0, a - 1);
    body = lines.slice(from, from + 5).map((l, k) => <p key={from + k} className={from + k === a ? 'lp a' : 'lp'}>{l.s || '\u266a'}</p>);
  }
  return (
    <button className="lcard" onClick={onOpen} aria-label="Open lyrics">
      <h4>Lyrics preview</h4>
      <div className="lcard-b">{body}</div>
    </button>
  );
}

/* ---------- right panel: Now playing ---------- */
export function NowPanel({ track, ctx, liked, lyr, cur, offset, upNext, onLike, onGo, onMore, onLyrics, onQueue, onClose }: any) {
  return (
    <>
      <div className="dock-h"><h3>{ctx || 'Now playing'}</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>
      {track ? (
        <div className="dock-b">
          <img className="dock-cover" key={track.id} src={track.thumb} alt="" />
          <div className="meta">
            <div><h2 title={track.title}>{track.title}</h2><p>{track.artist}</p></div>
            <button className={'ib heart' + (liked ? ' on' : '')} onClick={onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}><Icon n={liked ? 'check' : 'plus'} size={24} /></button>
            <button className="ib" onClick={onMore} aria-label="Song options"><Icon n="more" size={20} /></button>
          </div>
          <Preview lyr={lyr} cur={cur} offset={offset} onOpen={onLyrics} />
          {upNext.length > 0 && (
            <div className="next-card">
              <div className="nc-h"><h4>Next in queue</h4><button onClick={onQueue}>Open queue</button></div>
              {upNext.slice(0, 3).map((t: any, i: number) => (
                <button key={t.id + i} className="mini-row" onClick={() => onGo(t._i)}>
                  <img src={t.thumb} alt="" /><div><b>{t.title}</b><span>{t.artist}</span></div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="dock-empty"><img src="/logo-icon.png" alt="" /><p>Play a song and its cover and lyrics show up here.</p></div>
      )}
    </>
  );
}

/* ---------- right panel / page: Lyrics ---------- */
export function LyricsPanel({ track, lyr, cur, offset, setOffset, onSeek, onClose }: any) {
  return (
    <>
      {onClose && <div className="dock-h"><h3>Lyrics</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>}
      {!track ? <div className="dock-empty"><img src="/logo-icon.png" alt="" /><p>Play a song and its lyrics follow along here.</p></div> : (
        <>
          <div className="lyr-top">
            <div className="info"><b>{track.title}</b><span>{track.artist}</span></div>
            {lyr?.lines && (
              <div className="sync" title="If the words run early or late, nudge them">
                <button className="ib" onClick={() => setOffset(+(offset - 0.5).toFixed(1))} aria-label="Lyrics later"><Icon n="down" size={16} /></button>
                <span>{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</span>
                <button className="ib" onClick={() => setOffset(+(offset + 0.5).toFixed(1))} aria-label="Lyrics earlier"><Icon n="up" size={16} /></button>
              </div>
            )}
          </div>
          <LyricLines lyr={lyr} cur={cur} offset={offset} onSeek={onSeek} />
        </>
      )}
    </>
  );
}

/* ---------- right panel / page: Queue ---------- */
export function QueuePanel({ queue, idx, playing, loading, ctxName, onGo, onMove, onRemove, onClear, onMore, onClose }: any) {
  const [over, setOver] = useState<number | null>(null);
  const from = useRef<number | null>(null);
  const cur: T | undefined = queue[idx];
  const rest = queue.map((t: T, i: number) => ({ t, i })).filter((x: any) => x.i > idx);
  const mine = rest.filter((x: any) => !x.t.auto);
  const from_ = (ctxName || '').trim() || 'Your queue';
  const auto = rest.filter((x: any) => x.t.auto);

  const row = ({ t, i }: { t: T; i: number }) => (
    <div key={t.id + '-' + i} className={'qrow' + (over === i ? ' over' : '')} draggable
      onDragStart={() => { from.current = i; }} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(null)}
      onDrop={() => { if (from.current !== null) onMove(from.current, i); from.current = null; setOver(null); }} onDragEnd={() => { from.current = null; setOver(null); }}>
      <button className="qplay" onClick={() => onGo(i)} aria-label={`Play ${t.title}`}>
        <img src={t.thumb} alt="" loading="lazy" /><span className="qp"><Icon n="play" solid size={16} /></span>
      </button>
      <div className="info" onClick={() => onGo(i)}><b>{t.title}</b><span>{t.artist}</span></div>
      <button className="ib mo" onClick={() => onMore(t, i)} aria-label="More options"><Icon n="more" size={18} /></button>
      <button className="ib mo" onClick={() => onRemove(i)} aria-label="Remove from queue"><Icon n="x" size={16} /></button>
    </div>
  );

  return (
    <>
      {onClose && <div className="dock-h"><h3>Queue</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>}
      <div className="qwrap">
        {cur && (<>
          <h4 className="qh">Now playing</h4>
          <div className="qrow cur">
            <span className="qplay"><img src={cur.thumb} alt="" />{playing && <span className="qp on"><span className="eq"><i /><i /><i /></span></span>}</span>
            <div className="info"><b>{cur.title}</b><span>{cur.artist}</span></div>
          </div>
        </>)}
        {mine.length > 0 && (<>
          <div className="qh-row"><h4 className="qh">Next from: {from_}</h4><button className="qclear" onClick={onClear}>Clear queue</button></div>
          {mine.map(row)}
        </>)}
        {auto.length > 0 && (<>
          <h4 className="qh">Next from: Autoplay<span> &middot; based on what you play</span></h4>
          {auto.map(row)}
        </>)}
        {!cur && <div className="dock-empty"><img src="/logo-icon.png" alt="" /><p>Your queue is empty. Search for a song or play a playlist.</p></div>}
        {cur && !rest.length && <p className="mute pad">{loading ? 'Finding more songs for you...' : 'That is the end of your queue.'}</p>}
        {cur && rest.length > 0 && loading && <p className="mute pad">Finding more songs for you...</p>}
      </div>
    </>
  );
}
