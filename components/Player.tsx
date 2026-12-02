'use client';
import Icon from './Icon';
import { fmt } from '@/lib/types';

const BARS = Array.from({ length: 64 }, (_, i) => 22 + 78 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.55)));

export default function Player({ track, playing, cur, dur, shuffle, repeat, liked, open, onClose, onToggle, onPrev, onNext, onShuffle, onRepeat, onLike, onSeek, onSeekBy }: any) {
  const pct = dur ? Math.min(1, cur / dur) : 0;
  const seekAt = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };

  return (
    <aside className={'dock' + (open ? ' open' : '') + (playing ? ' on' : '')} aria-label="Player">
      <button className="dock-close ib" onClick={onClose} aria-label="Close player"><Icon n="down" size={22} /></button>

      <div className="turntable" aria-hidden="true">
        <div className="record">
          <div className={'rlabel' + (track ? ' art' : '')} style={track ? { backgroundImage: `url("${track.thumb}")` } : undefined} />
        </div>
        <div className="sheen" />
        <div className="pivot" />
        <div className="arm" />
      </div>

      <div className="meta">
        <div>
          <h2 title={track?.title}>{track?.title || 'Nothing playing'}</h2>
          <p>{track?.artist || 'Search for a song to drop the needle.'}</p>
        </div>
        {track && (
          <button className={'ib heart' + (liked ? ' on' : '')} onClick={onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}>
            <Icon n="heart" solid={liked} size={22} />
          </button>
        )}
      </div>

      <div>
        <div
          className="wave"
          role="slider"
          tabIndex={0}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(dur) || 0}
          aria-valuenow={Math.round(cur)}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekAt(e); }}
          onPointerMove={(e) => { if (e.buttons === 1) seekAt(e); }}
          onKeyDown={(e) => { if (e.key === 'ArrowRight') onSeekBy(5); if (e.key === 'ArrowLeft') onSeekBy(-5); }}
        >
          {BARS.map((h, i) => (
            <i key={i} className={i / BARS.length < pct ? 'd' : ''} style={{ ['--h' as any]: h + '%', ['--k' as any]: i }} />
          ))}
        </div>
        <div className="time"><span>{fmt(cur)}</span><span>{fmt(dur)}</span></div>
      </div>

      <div className="ctl">
        <button className={'cb' + (shuffle ? ' on' : '')} onClick={onShuffle} aria-label="Shuffle" aria-pressed={shuffle}><Icon n="shuffle" /></button>
        <button className="cb skip" onClick={onPrev} aria-label="Previous"><Icon n="prev" solid size={22} /></button>
        <button className="cb main" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={28} /></button>
        <button className="cb skip" onClick={onNext} aria-label="Next"><Icon n="next" solid size={22} /></button>
        <button className={'cb' + (repeat ? ' on' : '')} onClick={onRepeat} aria-label="Repeat" aria-pressed={repeat}><Icon n="repeat" /></button>
      </div>
    </aside>
  );
}
