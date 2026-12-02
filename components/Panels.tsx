'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import { Seek } from './Player';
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
    if (!el || !box.current || Date.now() - touched.current < 3500) return;
    box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [a, lines]);

  if (!lyr) return <p className="mute pad">Finding lyrics...</p>;
  if (!lines.length && !lyr.plain) {
    return (
      <div className="dock-empty">
        <Icon n="mic" size={28} />
        <div>
          <p>No lyrics found for this one.</p>
          <p className="small mute">Live versions and remixes sometimes have different titles.</p>
        </div>
      </div>
    );
  }
  if (!lines.length) return <div className="lyr plain"><p>{lyr.plain}</p></div>;
  return (
    <div className="lyr" ref={box} onWheel={() => (touched.current = Date.now())} onTouchMove={() => (touched.current = Date.now())}>
      {lines.map((l, i) => (
        <button key={i} data-a={i === a ? 1 : 0} className={i === a ? 'a' : i < a ? 'p' : ''} onClick={() => onSeek(Math.max(0, l.t - offset))}>{l.s || '\u266a'}</button>
      ))}
    </div>
  );
}

/* ---------- right panel: Now playing (CD, title, seek, lyrics, next up) ---------- */
export function NowPanel({
  track, ctx, liked, lyr, cur, dur, no, playing, offset,
  onLike, onMore, onLyrics, onSeek, onSeekBy, onClose, onToggle, onPrev, onNext, nextUp, onGo, onQueue,
}: any) {
  return (
    <>
      <div className="dock-h"><h3>{ctx || 'Now playing'}</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>
      {track ? (
        <div className="dock-b">
          <CdPlayer track={track} playing={playing} cur={cur} dur={dur} no={no} onToggle={onToggle} onPrev={onPrev} onNext={onNext} />
          <div className="meta">
            <div><h2 title={track.title}>{track.title}</h2><p>{track.artist}</p></div>
            <button className={'ib heart' + (liked ? ' on' : '')} onClick={onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}><Icon n={liked ? 'check' : 'plus'} size={22} /></button>
            <button className="ib" onClick={onMore} aria-label="Song options"><Icon n="more" size={20} /></button>
          </div>
          {onSeekBy && <Seek cur={cur} dur={dur} onSeek={(f: number) => dur && onSeek(f * dur)} onSeekBy={onSeekBy} />}
          <div className="lcard">
            <div className="lc-h"><h4>Lyrics</h4><button className="ib" onClick={onLyrics} aria-label="Expand lyrics" title="Expand lyrics"><Icon n="expand" size={18} /></button></div>
            <LyricLines lyr={lyr} cur={cur} offset={offset} onSeek={onSeek} />
          </div>
          {nextUp && nextUp.length > 0 && (
            <div className="next-card">
              <div className="nc-h"><h4>Next in queue</h4>{onQueue && <button onClick={onQueue}>Open queue</button>}</div>
              {nextUp.map(({ t, i }: { t: T; i: number }) => (
                <button key={t.id + '-' + i} className="mini-row" onClick={() => onGo(i)}>
                  <img src={t.thumb} alt="" width={44} height={44} loading="lazy" />
                  <div><b>{t.title}</b><span>{t.artist}</span></div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="dock-empty"><img src="/logo-icon.png" alt="" width={64} height={64} /><p>Play a song and its cover and lyrics show up here.</p></div>
      )}
    </>
  );
}

/* ---------- right panel / page: Lyrics ---------- */
export function LyricsPanel({ track, lyr, cur, offset, setOffset, onSeek, onClose }: any) {
  return (
    <>
      {onClose && <div className="dock-h"><h3>Lyrics</h3><button className="ib" onClick={onClose} aria-label="Close panel"><Icon n="x" size={18} /></button></div>}
      {!track ? <div className="dock-empty"><img src="/logo-icon.png" alt="" width={64} height={64} /><p>Play a song and its lyrics follow along here.</p></div> : (
        <>
          <div className="lyr-top">
            <div className="info"><b>{track.title}</b><span>{track.artist}</span></div>
            {lyr?.lines && (
              <div className="sync" title="If the words run early or late, nudge them">
                <button className="ib" onClick={() => setOffset(+(offset - 0.5).toFixed(1))} aria-label="Later (-0.5s)">-0.5</button>
                <span>{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</span>
                <button className="ib" onClick={() => setOffset(+(offset + 0.5).toFixed(1))} aria-label="Earlier (+0.5s)">+0.5</button>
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
    <div key={t.id + '-' + i} className={'qrow' + (t.auto ? ' auto' : '') + (over === i ? ' over' : '')} draggable
      onDragStart={() => { from.current = i; }} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(null)}
      onDrop={() => { if (from.current !== null) onMove(from.current, i); from.current = null; setOver(null); }} onDragEnd={() => { from.current = null; setOver(null); }}>
      <button className="qplay" onClick={() => onGo(i)} aria-label={`Play ${t.title}`}>
        <img src={t.thumb} alt="" width={48} height={48} loading="lazy" /><span className="qp"><Icon n="play" solid size={16} /></span>
      </button>
      <div className="info" onClick={() => onGo(i)}>
        <b>{t.title}</b>
        <span>{t.artist}{t.auto && <span className="qbadge">Suggested</span>}</span>
      </div>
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
            <span className="qplay"><img src={cur.thumb} alt="" width={48} height={48} />{playing && <span className="qp on"><span className="eq"><i /><i /><i /></span></span>}</span>
            <div className="info"><b>{cur.title}</b><span>{cur.artist}</span></div>
          </div>
        </>)}
        {mine.length > 0 && (<>
          <div className="qh-row"><h4 className="qh">Next from: {from_}</h4><button className="qclear btn ghost sm" onClick={onClear}>Clear queue</button></div>
          {mine.map(row)}
        </>)}
        {auto.length > 0 && (<>
          <h4 className="qh">Next from: Autoplay<span> &middot; picked from your taste</span></h4>
          {auto.map(row)}
        </>)}
        {!cur && (
          <div className="dock-empty">
            <img src="/logo-icon.png" alt="" width={64} height={64} />
            <p>Your queue is empty. Search for a song to start.</p>
            <Link className="btn solid sm" href="/search">Search</Link>
          </div>
        )}
        {cur && !rest.length && <p className="mute pad">{loading ? 'Finding more songs for you...' : 'That is the end of your queue.'}</p>}
        {cur && rest.length > 0 && loading && <p className="mute pad">Finding more songs for you...</p>}
      </div>
    </>
  );
}
