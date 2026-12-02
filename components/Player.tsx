'use client';
import Icon from './Icon';
import { fmt } from '@/lib/types';

/* ---------- Seek bar ---------- */
export function Seek({ cur, dur, onSeek, onSeekBy, under = false }: any) {
  const pct = dur ? Math.min(100, (cur / dur) * 100) : 0;
  const at = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  return (
    <div className={'seek' + (under ? ' under' : '')}>
      <span className="t">{fmt(cur)}</span>
      <div
        className="track"
        role="slider"
        tabIndex={0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur) || 0}
        aria-valuenow={Math.round(cur)}
        aria-valuetext={`${fmt(cur)} of ${fmt(dur)}`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
        onPointerMove={(e) => { if (e.buttons === 1) at(e); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeekBy(5);
          if (e.key === 'ArrowLeft') onSeekBy(-5);
          if (e.key === 'Home') onSeek(0);
          if (e.key === 'End') onSeek(1);
        }}
      >
        <i style={{ width: pct + '%' }} />
      </div>
      <span className="t r">{fmt(dur)}</span>
    </div>
  );
}

export function Controls({ playing, shuffle, repeat, onToggle, onPrev, onNext, onShuffle, onRepeat }: any) {
  return (
    <div className="ctl">
      <button className={'cb' + (shuffle ? ' on' : '')} onClick={onShuffle} aria-label="Shuffle" aria-pressed={shuffle}><Icon n="shuffle" size={20} /></button>
      <button className="cb skip" onClick={onPrev} aria-label="Previous"><Icon n="prev" solid size={22} /></button>
      <button className="cb main" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={22} /></button>
      <button className="cb skip" onClick={onNext} aria-label="Next"><Icon n="next" solid size={22} /></button>
      <button className={'cb' + (repeat ? ' on' : '')} onClick={onRepeat} aria-label="Repeat" aria-pressed={repeat}><Icon n="repeat" size={20} /></button>
    </div>
  );
}

/* ---------- Bottom player bar (desktop) ---------- */
export default function Player(p: any) {
  const { track, playing, cur, dur, liked, vol, panel } = p;
  return (
    <footer className={'pbar' + (playing ? ' on' : '')} aria-label="Player">
      <div className="pl">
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
          </>
        ) : (
          <span className="mute">Search for a song to start vibing</span>
        )}
      </div>

      <div className="pc">
        <Controls {...p} />
        <Seek cur={cur} dur={dur} onSeek={p.onSeek} onSeekBy={p.onSeekBy} />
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
        <button className="ib full-btn" onClick={p.onFull} aria-label="Full screen"><Icon n="full" size={18} /></button>
      </div>
    </footer>
  );
}
