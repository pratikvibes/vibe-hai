'use client';
import Icon from './Icon';

/* A 90s portable CD player. The song's cover is printed on the disc, the disc spins while music plays,
   the green LCD shows track number and time. All sizes use container units (cqw), so the same player
   scales from the side panel to the phone's full screen. Styles: "90s CD player" in app/globals.css. */

type P = {
  track?: { id: string; title: string; thumb: string } | null;
  playing: boolean; cur: number; dur: number; no?: number;
  buttons?: boolean; onToggle?: () => void; onPrev?: () => void; onNext?: () => void;
};

const two = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');
const clock = (s: number) => `${two(s / 60)}:${two(s % 60)}`;
const SEGS = 16;

export default function CdPlayer({ track, playing, cur, dur, no = 1, buttons = true, onToggle, onPrev, onNext }: P) {
  const lit = dur ? Math.round(Math.min(1, cur / dur) * SEGS) : 0;
  return (
    <div className={'cdp' + (playing ? ' on' : '') + (track ? '' : ' blank') + (buttons ? '' : ' nobtn')} role="img" aria-label={track ? `Now playing: ${track.title}` : 'CD player, no disc'}>
      <div className="cdp-body">
        <div className="cdp-brand"><b>Vibe Hai</b><span className="cdp-tag">Anti-skip</span></div>

        <div className="cdp-well">
          <i className="cdp-hinge" />
          <div className="cdp-bezel">
            {track && (
              <div className="cdp-disc" key={track.id}>
                <div className="cdp-spin">
                  <div className="cdp-art" style={{ backgroundImage: `url("${track.thumb}")` }} />
                  <i className="cdp-rim" /><i className="cdp-ring" /><i className="cdp-hub" />
                </div>
              </div>
            )}
            <i className="cdp-sheen" /><i className="cdp-glare" />
          </div>
        </div>

        <div className="cdp-lcd" aria-hidden="true">
          {track ? (
            <>
              <span className="l-left"><span>TRK {two(no)}</span><span className="l-ico">{playing ? '\u25B6' : '\u275A\u275A'}</span></span>
              <span className="l-time">{clock(cur)}</span>
              <span className="l-bar">{Array.from({ length: SEGS }, (_, i) => <i key={i} className={i < lit ? 'on' : ''} />)}</span>
            </>
          ) : (
            <span className="l-none">NO DISC</span>
          )}
        </div>

        {buttons && (
          <div className="cdp-btns">
            <button className="cdp-b" onClick={onPrev} aria-label="Previous"><Icon n="prev" solid size={18} /></button>
            <button className="cdp-b main" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={20} /></button>
            <button className="cdp-b" onClick={onNext} aria-label="Next"><Icon n="next" solid size={18} /></button>
          </div>
        )}
      </div>
    </div>
  );
}
