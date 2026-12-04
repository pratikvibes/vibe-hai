'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import type { Line, Lyr, T } from '@/lib/types';

/* index of the line being sung at time t (binary search) */
export function activeLine(lines: Line[], t: number) {
  let lo = 0, hi = lines.length - 1, a = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= t) { a = m; lo = m + 1; } else hi = m - 1; }
  return a;
}

/* ---------- full synced lyrics ---------- */
export function LyricLines({ lyr, cur, offset, onSeek, onPick }: { lyr: Lyr; cur: number; offset: number; onSeek: (s: number) => void; onPick?: (l: Line) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(0);
  const lines = lyr?.lines || [];
  const a = useMemo(() => activeLine(lines, cur + offset), [lines, cur, offset]);

  const lastA = useRef(-1);
  const center = (smooth: boolean) => {
    const el = box.current?.querySelector('[data-a="1"]') as HTMLElement | null;
    if (!el || !box.current) return;
    box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: smooth ? 'smooth' : 'auto' });
  };

  useEffect(() => {
    if (document.visibilityState === 'hidden') return; // hidden tab: nothing to animate, the jump happens on return
    if (Date.now() - touched.current < 3500) { lastA.current = a; return; } // let the user scroll freely for a moment
    const far = Math.abs(a - lastA.current) > 2; // a big jump (seek, tab return) snaps instead of racing past every line
    lastA.current = a;
    center(!far);
  }, [a, lines]); // eslint-disable-line

  useEffect(() => { // coming back to the tab: snap straight to the line being sung right now
    const back = () => { if (document.visibilityState === 'visible') { touched.current = 0; requestAnimationFrame(() => center(false)); } };
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, []); // eslint-disable-line

  if (!lyr) return <div className="lyr-skel" role="status" aria-label="Finding lyrics">{[70, 90, 55, 80, 65].map((w, i) => <i className="sk" key={i} style={{ width: w + '%' }} />)}</div>;
  if (!lines.length && !lyr.plain) return <div className="lyr-none"><Icon n="lyrics" size={28} /><b>No lyrics found for this one</b><span>Live titles sometimes differ from the studio version.</span></div>;
  if (!lines.length) return <div className="lyr plain"><p>{lyr.plain}</p></div>;
  return (
    <div className={'lyr' + (onPick ? ' pick' : '')} ref={box} onWheel={() => (touched.current = Date.now())} onTouchMove={() => (touched.current = Date.now())}>
      {lines.map((l, i) => (
        <button key={i} data-a={i === a ? 1 : 0} className={i === a ? 'a' : i < a ? 'p' : ''} onClick={() => (onPick ? onPick(l) : onSeek(Math.max(0, l.t - offset)))}>{l.s || '\u266a'}</button>
      ))}
    </div>
  );
}

/* ---------- right panel: Now playing (cover, title, big live lyrics) ---------- */
export function NowPanel({ track, ctx, liked, lyr, cur, dur, no, playing, offset, onLike, onMore, onLyrics, onSeek, onClose, onToggle, onPrev, onNext }: any) {
  return (
    <>
      <div className="dock-h"><h3>{ctx || 'Now playing'}</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>
      {track ? (
        <div className="dock-b">
          <CdPlayer track={track} playing={playing} cur={cur} dur={dur} no={no} onToggle={onToggle} onPrev={onPrev} onNext={onNext} />
          <div className="meta">
            <div><h2 title={track.title}>{track.title}</h2><p>{track.artist}</p></div>
            <button className={'ib heart' + (liked ? ' on' : '')} onClick={onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}><Icon n={liked ? 'check' : 'plus'} size={24} /></button>
            <button className="ib" onClick={onMore} aria-label="Song options"><Icon n="more" size={20} /></button>
          </div>
          <div className="lcard">
            <div className="lc-h"><h4>Lyrics</h4><button className="ib" onClick={onLyrics} aria-label="Expand lyrics" title="Expand lyrics"><Icon n="expand" size={18} /></button></div>
            <LyricLines lyr={lyr} cur={cur} offset={offset} onSeek={onSeek} />
          </div>
        </div>
      ) : (
        <div className="dock-empty"><img src="/logo-mark.svg" alt="" width={72} height={72} /><p>Play a song and its cover and lyrics show up here.</p><Link className="btn solid sm" href="/search">Find a song</Link></div>
      )}
    </>
  );
}

/* ---------- right panel / page: Lyrics ---------- */
export function LyricsPanel({ track, lyr, cur, offset, setOffset, onSeek, onClose }: any) {
  const [pick, setPick] = useState(false);
  useEffect(() => setPick(false), [track?.id]);
  const SRC: Record<string, string> = { lrclib: 'LRCLIB', netease: 'NetEase', qq: 'QQ Music', 'lyrics.ovh': 'lyrics.ovh', kugou: 'Kugou', simpmusic: 'SimpMusic', lrcmux: 'lrcmux', youtube: 'YouTube captions' };
  const NOTE: Record<string, string> = { captions: 'Lined up with this video\u2019s captions.', 'captions-only': 'Built from auto-captions, so some words may be off.', estimated: 'Timing is estimated for this song. Tap Sync on the line you are hearing to lock it in.' };
  return (
    <>
      {onClose && <div className="dock-h"><h3>Lyrics</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>}
      {!track ? <div className="dock-empty"><img src="/logo-mark.svg" alt="" width={72} height={72} /><p>Play a song and its lyrics follow along here.</p><Link className="btn solid sm" href="/search">Find a song</Link></div> : (
        <>
          <div className="lyr-top">
            <div className="info"><b>{track.title}</b><span>{track.artist}{lyr?.source ? ` \u00b7 via ${SRC[lyr.source] || lyr.source}` : ''}</span></div>
            {lyr?.lines && (
              <div className="sync" title="If the words run early or late, nudge them">
                <button className="ib txt" onClick={() => setOffset(+(offset - 0.5).toFixed(1))} aria-label="Lyrics later, minus half a second" title="Later"><Icon n="down" size={14} />&minus;0.5</button>
                <span aria-live="polite">{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</span>
                <button className="ib txt" onClick={() => setOffset(+(offset + 0.5).toFixed(1))} aria-label="Lyrics earlier, plus half a second" title="Earlier"><Icon n="up" size={14} />+0.5</button>
                <button className={'ib txt' + (pick ? ' on' : '')} onClick={() => setPick(!pick)} aria-pressed={pick} title="Tap the line you are hearing right now and the lyrics lock to it">{pick ? 'Cancel' : 'Sync'}</button>
                {offset !== 0 && !pick && <button className="ib txt" onClick={() => setOffset(0)} title="Back to the original timing">Reset</button>}
              </div>
            )}
          </div>
          {pick && <p className="sync-hint" role="status">Tap the line you are hearing right now.</p>}
          {!pick && lyr?.sync && <p className="sync-hint" role="note">{NOTE[lyr.sync]}</p>}
          <LyricLines lyr={lyr} cur={cur} offset={offset} onSeek={onSeek} onPick={pick ? (l: Line) => { setOffset(+(l.t - cur).toFixed(1)); setPick(false); } : undefined} />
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
    <div key={t.id + '-' + i} className={'qrow' + (over === i ? ' over' : '') + (t.auto ? ' auto' : '')} draggable
      onDragStart={() => { from.current = i; }} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(null)}
      onContextMenu={(e) => onMore(t, i, e)} onDrop={() => { if (from.current !== null) onMove(from.current, i); from.current = null; setOver(null); }} onDragEnd={() => { from.current = null; setOver(null); }}>
      <span className="grip" aria-hidden="true"><Icon n="grip" size={16} /></span>
      <button className="qplay" onClick={() => onGo(i)} aria-label={`Play ${t.title}`}>
        <img src={t.thumb} alt="" loading="lazy" /><span className="qp"><Icon n="play" solid size={16} /></span>
      </button>
      <div className="info" onClick={() => onGo(i)}><b>{t.title}</b><span>{t.artist}</span></div>
      <div className="qact">
        <button className="ib mo" onClick={() => onMore(t, i)} aria-label="Song options"><Icon n="more" size={18} /></button>
        <button className="ib mo" onClick={() => onRemove(i)} aria-label="Remove from queue"><Icon n="x" size={16} /></button>
      </div>
    </div>
  );

  return (
    <>
      {onClose && <div className="dock-h"><h3>Queue</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>}
      <div className="qwrap">
        {cur && (<>
          <h4 className="qh">Now playing</h4>
          <div className="qrow cur" onContextMenu={(e) => onMore(cur, idx, e)}>
            <span className="qplay"><img src={cur.thumb} alt="" />{playing && <span className="qp on"><span className="eq"><i /><i /><i /></span></span>}</span>
            <div className="info"><b>{cur.title}</b><span>{cur.artist}</span></div>
          </div>
        </>)}
        {mine.length > 0 && (<>
          <div className="qh-row"><h4 className="qh">Next from: {from_}</h4><button className="qclear" onClick={onClear}>Clear queue</button></div>
          {mine.map(row)}
        </>)}
        {auto.length > 0 && (<>
          <h4 className="qh">Next from: Autoplay<span> &middot; picked from your taste</span></h4>
          {auto.map(row)}
        </>)}
        {!cur && <div className="dock-empty"><img src="/logo-mark.svg" alt="" width={72} height={72} /><p>Your queue is empty. Search for a song to start.</p><Link className="btn solid sm" href="/search">Search</Link></div>}
        {cur && !rest.length && <p className="mute pad" aria-live="polite">{loading ? 'Finding more songs for you...' : 'That is the end of your queue.'}</p>}
        {cur && rest.length > 0 && loading && <p className="mute pad">Finding more songs for you...</p>}
      </div>
    </>
  );
}
