'use client';
import Icon from './Icon';
import { fmt } from '@/lib/types';

/* ---------- Seek bar (thin Spotify-style slider) ---------- */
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
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
        onPointerMove={(e) => { if (e.buttons === 1) at(e); }}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') onSeekBy(5); if (e.key === 'ArrowLeft') onSeekBy(-5); }}
      >
        <i style={{ width: pct + '%' }} />
      </div>
      <span className="t r">{fmt(dur)}</span>
    </div>
  );
}

function Controls({ playing, shuffle, repeat, onToggle, onPrev, onNext, onShuffle, onRepeat }: any) {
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

/* ---------- Bottom player bar (desktop) + full screen player (phone) ---------- */
export default function Player(p: any) {
  const { track, playing, cur, dur, liked, vol, open, tab } = p;
  return (
    <>
      <footer className={'pbar' + (playing ? ' on' : '')} aria-label="Player">
        <div className="pl">
          {track ? (
            <>
              <img src={track.thumb} alt="" />
              <div className="info">
                <b title={track.title}>{track.title}</b>
                <span>{track.artist}</span>
              </div>
              <button className={'ib heart' + (liked ? ' on' : '')} onClick={p.onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}>
                <Icon n="heart" solid={liked} size={18} />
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
          <button className={'ib' + (tab === 'Lyrics' ? ' act' : '')} onClick={p.onLyrics} aria-label="Lyrics"><Icon n="lyrics" size={18} /></button>
          <button className={'ib' + (tab === 'Queue' ? ' act' : '')} onClick={p.onQueue} aria-label="Queue"><Icon n="queue" size={18} /></button>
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
          />
        </div>
      </footer>

      {/* phone: full screen now playing */}
      <section className={'sheet' + (open ? ' open' : '') + (playing ? ' on' : '')} aria-label="Now playing">
        {track && <div className="sheet-bg" key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} />}
        <div className="sheet-in">
          <div className="sheet-top">
            <button className="ib" onClick={p.onClose} aria-label="Close player"><Icon n="down" size={26} /></button>
            <span>Now playing</span>
            <button className="ib" onClick={p.onMore} aria-label="Song options"><Icon n="more" size={22} /></button>
          </div>
          <div className="cover-wrap">
            {track ? <img className="cover" key={track.id} src={track.thumb} alt="" /> : <div className="cover ph"><img src="/logo-icon.png" alt="" /></div>}
          </div>
          <div className="meta">
            <div>
              <h2 title={track?.title}>{track?.title || 'Nothing playing'}</h2>
              <p>{track?.artist || 'Search for a song to drop the needle.'}</p>
            </div>
            {track && (
              <button className={'ib heart' + (liked ? ' on' : '')} onClick={p.onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}>
                <Icon n="heart" solid={liked} size={26} />
              </button>
            )}
          </div>
          <Seek cur={cur} dur={dur} onSeek={p.onSeek} onSeekBy={p.onSeekBy} under />
          <Controls {...p} />
          <div className="sheet-foot">
            <button className="ib" onClick={p.onLyrics} aria-label="Lyrics"><Icon n="lyrics" size={22} /></button>
            <button className="ib" onClick={p.onQueue} aria-label="Queue"><Icon n="queue" size={22} /></button>
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- Right panel: now playing (desktop) ---------- */
export function NowPanel({ track, liked, queue, idx, onLike, onGo, onMore }: any) {
  const upNext = queue.slice(idx + 1, idx + 5);
  return (
    <aside className="dock" aria-label="Now playing">
      <div className="dock-h"><h3>Now playing</h3>{track && <button className="ib" onClick={onMore} aria-label="Song options"><Icon n="more" size={18} /></button>}</div>
      {track ? (
        <>
          <img className="dock-cover" key={track.id} src={track.thumb} alt="" />
          <div className="meta">
            <div>
              <h2 title={track.title}>{track.title}</h2>
              <p>{track.artist}</p>
            </div>
            <button className={'ib heart' + (liked ? ' on' : '')} onClick={onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}>
              <Icon n="heart" solid={liked} size={22} />
            </button>
          </div>
          {upNext.length > 0 && (
            <div className="next-card">
              <h4>Next in queue</h4>
              {upNext.map((t: any, i: number) => (
                <button key={t.id + i} className="mini-row" onClick={() => onGo(idx + 1 + i)}>
                  <img src={t.thumb} alt="" />
                  <div><b>{t.title}</b><span>{t.artist}</span></div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="dock-empty">
          <img src="/logo-icon.png" alt="" />
          <p>Play a song and its cover shows up here.</p>
        </div>
      )}
    </aside>
  );
}
