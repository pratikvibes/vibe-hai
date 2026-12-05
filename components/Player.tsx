'use client';
import { useRef, useState } from 'react';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import { DlIconBtn } from './DownloadCenter';
import { SkelNowPlaying } from './Skeletons';
import { fmt } from '@/lib/types';

/* ---------- Seek bar ---------- */
export function Seek({ cur, dur, onSeek, onSeekBy, ab, under = false }: any) {
  const [hoverFrac, setHoverFrac] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const pct = dur ? Math.min(100, (cur / dur) * 100) : 0;

  const calcFrac = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return 0;
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };

  const hasRange = !!(dur > 0 && ab && ab.start !== null && ab.end !== null && ab.end > ab.start);
  const sPct = hasRange ? Math.max(0, Math.min(100, (ab.start / dur) * 100)) : 0;
  const ePct = hasRange ? Math.max(0, Math.min(100, (ab.end / dur) * 100)) : 0;
  const hoverPct = hoverFrac !== null ? hoverFrac * 100 : 0;

  return (
    <div className={'seek' + (under ? ' under' : '')}>
      <span className="t">{fmt(cur)}</span>
      <div
        className={'track' + (hoverFrac !== null && dur > 0 ? ' hovering' : '')}
        role="slider"
        tabIndex={0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur) || 0}
        aria-valuenow={Math.round(cur)}
        aria-valuetext={`${fmt(cur)} of ${fmt(dur)}`}
        onPointerEnter={(e) => { if (e.pointerType !== 'touch' && dur > 0) setHoverFrac(calcFrac(e)); }}
        onMouseMove={(e) => { if (dur > 0) setHoverFrac(calcFrac(e)); }}
        onPointerDown={(e) => {
          setDragging(true);
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
          const f = calcFrac(e);
          if (dur > 0) setHoverFrac(f);
          onSeek(f);
        }}
        onPointerMove={(e) => {
          const f = calcFrac(e);
          if ((e.pointerType !== 'touch' || e.buttons === 1) && dur > 0) setHoverFrac(f);
          if (e.buttons === 1) onSeek(f);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => { setDragging(false); setHoverFrac(null); }}
        onPointerLeave={() => { if (!dragging) setHoverFrac(null); }}
        onMouseLeave={() => { if (!dragging) setHoverFrac(null); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeekBy(5);
          else if (e.key === 'ArrowLeft') onSeekBy(-5);
          else if (e.key === 'Home') onSeek(0);
          else if (e.key === 'End') onSeek(0.999);
        }}
      >
        {hasRange && (
          <span
            className={'seek-ab-range' + (ab.active ? ' on' : '')}
            style={{ left: `${sPct}%`, width: `${Math.max(0.4, ePct - sPct)}%` }}
            aria-hidden="true"
          />
        )}
        <i style={{ width: pct + '%' }} />
        {dur > 0 && ab?.start !== null && ab?.start !== undefined && (
          <span
            className={'seek-ab-pin a' + (ab.active ? ' on' : '')}
            style={{ left: `${Math.max(0, Math.min(100, (ab.start / dur) * 100))}%` }}
            aria-hidden="true"
          />
        )}
        {dur > 0 && ab?.end !== null && ab?.end !== undefined && (
          <span
            className={'seek-ab-pin b' + (ab.active ? ' on' : '')}
            style={{ left: `${Math.max(0, Math.min(100, (ab.end / dur) * 100))}%` }}
            aria-hidden="true"
          />
        )}
        {hoverFrac !== null && dur > 0 && (
          <>
            <span className="seek-cur" style={{ left: `${hoverPct}%` }} aria-hidden="true" />
            <span
              className="seek-tip"
              style={{ left: `clamp(22px, ${hoverPct}%, calc(100% - 22px))` }}
              aria-hidden="true"
            >
              {fmt(hoverFrac * dur)}
            </span>
          </>
        )}
      </div>
      <span className="t r">{fmt(dur)}</span>
    </div>
  );
}

export function Controls({ playing, shuffle, repeat, ab, hasTrack = true, onToggle, onPrev, onNext, onShuffle, onRepeat, onAbOpen }: any) {
  const abArmed = ab && (ab.start !== null || ab.end !== null);
  return (
    <div className="ctl">
      <button className={'cb' + (shuffle ? ' on' : '')} onClick={onShuffle} aria-label="Shuffle" aria-pressed={shuffle}><Icon n="shuffle" size={20} /></button>
      <button className="cb skip" onClick={onPrev} aria-label="Previous"><Icon n="prev" solid size={22} /></button>
      <button className="cb main" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={22} /></button>
      <button className="cb skip" onClick={onNext} aria-label="Next"><Icon n="next" solid size={22} /></button>
      <button className={'cb' + (repeat !== 'off' ? ' on' : '')} onClick={onRepeat} aria-label={repeat === 'one' ? 'Loop this song' : repeat === 'all' ? 'Loop playlist' : 'Loop off'} aria-pressed={repeat !== 'off'}><Icon n={repeat === 'one' ? 'repeat1' : 'repeat'} size={20} /></button>
      {onAbOpen && (
        <button
          className={'cb ab-btn' + (ab?.active ? ' on' : abArmed ? ' armed' : '')}
          onClick={onAbOpen}
          disabled={!hasTrack}
          aria-label={ab?.active && ab.start !== null && ab.end !== null ? `Looping ${fmt(ab.start)} to ${fmt(ab.end)}` : 'Loop song section'}
          aria-pressed={!!ab?.active}
          title={ab?.active && ab.start !== null && ab.end !== null ? `Section loop: ${fmt(ab.start)} – ${fmt(ab.end)}` : 'Loop song section (A-B)'}
        >
          <Icon n="abloop" size={20} />
        </button>
      )}
    </div>
  );
}

/* ---------- Bottom player bar (desktop) + full screen player (phone, route /now-playing) ---------- */
export default function Player(p: any) {
  const { track, playing, cur, dur, liked, vol, open, panel, ab } = p;
  const y0 = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  // swipe down anywhere on the top / cover area closes the sheet; pointer capture only starts once it is a real drag, so taps on buttons still work
  const cap = useRef(false);
  const down = (e: React.PointerEvent) => { y0.current = e.clientY; cap.current = false; };
  const move = (e: React.PointerEvent) => {
    if (y0.current === null) return;
    const d = e.clientY - y0.current;
    if (!cap.current && d > 10) { cap.current = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {} }
    if (cap.current) setDrag(Math.max(0, d));
  };
  const up = () => { const d = drag; y0.current = null; cap.current = false; setDrag(0); if (d > 80) p.onClose(); };

  return (
    <>
      <footer className={'pbar' + (playing ? ' on' : '')} aria-label="Player">
        <div className="pl" onContextMenu={p.onCtx}>
          {track ? (
            <>
              <button className="pl-cover" onClick={p.onOpenNow} aria-label="Open Now playing" title="Open Now playing">
                <img src={track.thumb} alt="" width={56} height={56} /><span className="pl-exp"><Icon n="expand" size={18} /></span>
              </button>
              <div className="info">
                <b title={track.title}>{track.title}</b>
                <span>{track.artist}</span>
              </div>
              <button className={'ib heart' + (liked ? ' on' : '')} onClick={p.onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}>
                <Icon n={liked ? 'check' : 'plus'} size={18} />
              </button>
              <DlIconBtn track={track} state={p.dlState || null} onClick={p.onDownload} size={18} />
            </>
          ) : p.loading ? (
            <SkelNowPlaying />
          ) : (
            <span className="mute">Search for a song to start vibing</span>
          )}
        </div>

        <div className="pc">
          <Controls {...p} hasTrack={!!track} />
          <Seek cur={cur} dur={dur} ab={ab} onSeek={p.onSeek} onSeekBy={p.onSeekBy} />
        </div>

        <div className="pr">
          <button className={'ib' + (panel === 'now' ? ' act' : '')} onClick={() => p.onPanel('now')} aria-label="Now playing view" aria-pressed={panel === 'now'}><Icon n="nowview" size={18} /></button>
          <button className={'ib' + (panel === 'lyrics' ? ' act' : '')} onClick={() => p.onPanel('lyrics')} aria-label="Lyrics" aria-pressed={panel === 'lyrics'}><Icon n="mic" size={18} /></button>
          <button className={'ib' + (panel === 'queue' ? ' act' : '')} onClick={() => p.onPanel('queue')} aria-label="Queue" aria-pressed={panel === 'queue'}><Icon n="queue" size={18} /></button>
          <button className="ib" onClick={p.onMute} aria-label={vol === 0 ? 'Unmute' : 'Mute'}><Icon n={vol === 0 ? 'mute' : 'vol'} size={18} /></button>
          <input
            className="vol"
            type="range"
            min={0}
            max={100}
            value={vol}
            style={{ ['--v' as any]: vol + '%' }}
            onChange={(e) => p.onVol(+e.target.value)}
            aria-label="Volume"
            aria-valuetext={`Volume ${vol} percent`}
          />
          <button className="ib hide-tab" onClick={p.onFull} aria-label="Full screen"><Icon n="full" size={18} /></button>
        </div>
      </footer>

      {/* phone: full screen now playing (route /now-playing) */}
      <section className={'sheet' + (open ? ' open' : '') + (playing ? ' on' : '')} aria-label="Now playing" aria-hidden={!open}
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}>
        <div className="sheet-in">
          {track && <div className="nf-bg" key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} aria-hidden="true" />}
          <div className="sheet-swipe" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="sheet-top">
            <button className="ib" onClick={p.onClose} aria-label="Close player"><Icon n="down" size={26} /></button>
            <span className="grab" aria-hidden="true" />
            <button className="ib" onClick={p.onMore} aria-label="Song options"><Icon n="more" size={22} /></button>
          </div>
          <p className="sheet-kick">Now playing</p>
          <div className="cover-wrap">
            <CdPlayer track={track} playing={playing} cur={cur} dur={dur} no={p.no} buttons={false} />
          </div>
          </div>
          <div className="meta">
            <div>
              <h2 title={track?.title}>{track?.title || 'Nothing playing'}</h2>
              <p>{track?.artist || 'Search for a song to drop the needle.'}</p>
            </div>
            {track && (
              <button className={'ib heart' + (liked ? ' on' : '')} onClick={p.onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}>
                <Icon n={liked ? 'check' : 'plus'} size={26} />
              </button>
            )}
          </div>
          <Seek cur={cur} dur={dur} ab={ab} onSeek={p.onSeek} onSeekBy={p.onSeekBy} under />
          <Controls {...p} hasTrack={!!track} />
          <div className="sheet-foot">
            <button className="sf" onClick={p.onLyrics}><Icon n="lyrics" size={22} />Lyrics</button>
            {p.onAbOpen && (
              <button className={'sf' + (ab?.active ? ' done' : '')} onClick={p.onAbOpen} disabled={!track} aria-pressed={!!ab?.active}>
                <Icon n="abloop" size={22} />{ab?.active && ab.start !== null && ab.end !== null ? `${fmt(ab.start)}–${fmt(ab.end)}` : 'Loop A-B'}
              </button>
            )}
            <button className="sf" onClick={p.onQueue}><Icon n="queue" size={22} />Queue</button>
          </div>
        </div>
      </section>
    </>
  );
}
