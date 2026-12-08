'use client';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import { Seek } from './Player';
import { LyricLines } from './Panels';
import { fmt } from '@/lib/types';

/* If anything in the full screen view ever throws, show nothing for that part instead of the "Oops" page. */
class Guard extends Component<{ children: ReactNode; fallback?: ReactNode; onFail?: () => void }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { this.props.onFail?.(); }
  render() { return this.state.bad ? (this.props.fallback ?? null) : this.props.children; }
}

/* Desktop full screen: the song cover, heavily blurred, as the backdrop.
   Left: the record, the song name, and the artist (small). Right: synced lyrics. Nothing else. */
export default function NowFull(p: any) {
  const { track, playing, cur, dur, lyr, offset, ab, abOpen } = p;
  const [idle, setIdle] = useState(false); const t = useRef<any>(null);
  const wake = () => { setIdle(false); clearTimeout(t.current); t.current = setTimeout(() => setIdle(true), 3200); };
  useEffect(() => { wake(); return () => clearTimeout(t.current); }, []); // eslint-disable-line
  if (!track) return null;
  const abArmed = !!(ab && (ab.start !== null || ab.end !== null));
  const abLabel = ab?.active && ab.start !== null && ab.end !== null
    ? `Loop ${fmt(ab.start)} \u2013 ${fmt(ab.end)}`
    : abArmed && ab.start !== null
      ? `Loop from ${fmt(ab.start)}`
      : 'Loop section (A-B)';

  return (
    <Guard onFail={p.onClose}>
      <section className={'nf' + (idle && !abOpen ? ' idle' : '')} role="dialog" aria-modal="true" aria-label="Now playing, full screen" onMouseMove={wake} onPointerDown={wake} onKeyDown={wake}>
        <div className="nf-bg" key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} aria-hidden="true" />
        <div className="nf-shade" aria-hidden="true" />
        <button className="ib lg nf-close" onClick={p.onClose} aria-label="Close full screen"><Icon n="x" size={24} /></button>
        <span className="nf-hint" aria-hidden="true">Press <kbd>Esc</kbd> to close</span>

        <div className="nf-left">
          <div className="nf-disc"><CdPlayer track={track} playing={playing} /></div>
          <div className="nf-t"><h2 title={track.title}>{track.title}</h2><p>{track.artist}</p></div>
          <div className="nf-ctl">
            <Seek
              cur={cur || 0}
              dur={dur || 0}
              ab={ab}
              onSeek={(f: number) => dur && p.onSeek?.(f * dur)}
              onSeekBy={(s: number) => p.onSeek?.(Math.max(0, Math.min(dur || 0, (cur || 0) + s)))}
            />
            <div className="nf-btns">
              <button className="ib lg" onClick={p.onPrev} aria-label="Previous"><Icon n="prev" solid size={26} /></button>
              <button className="playbig" onClick={p.onToggle} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={28} /></button>
              <button className="ib lg" onClick={p.onNext} aria-label="Next"><Icon n="next" solid size={26} /></button>
            </div>
            {p.onAbOpen && (
              <div className="nf-tools">
                <button
                  className={'nf-ab' + (ab?.active ? ' on' : abArmed ? ' armed' : '')}
                  onClick={() => { wake(); p.onAbOpen(); }}
                  aria-label={ab?.active && ab.start !== null && ab.end !== null ? `Looping ${fmt(ab.start)} to ${fmt(ab.end)}` : 'Loop song section'}
                  aria-pressed={!!ab?.active}
                  title="Loop song section (A-B)"
                >
                  <Icon n="abloop" size={18} />
                  <span>{abLabel}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="nf-right" aria-label="Lyrics">
          <Guard fallback={<div className="lyr-none"><Icon n="lyrics" size={28} /><b>Lyrics are not available right now</b></div>}>
            <LyricLines lyr={lyr} cur={cur || 0} offset={offset || 0} onSeek={p.onLyricSeek || (() => {})} />
          </Guard>
        </div>
      </section>
    </Guard>
  );
}