'use client';
import { Component, type ReactNode } from 'react';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import { LyricLines } from './Panels';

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
  const { track, playing, cur, lyr, offset } = p;
  if (!track) return null;
  return (
    <Guard onFail={p.onClose}>
      <section className="nf" role="dialog" aria-modal="true" aria-label="Now playing, full screen">
        <div className="nf-bg" key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} aria-hidden="true" />
        <div className="nf-shade" aria-hidden="true" />
        <button className="ib lg nf-close" onClick={p.onClose} aria-label="Close full screen"><Icon n="x" size={24} /></button>

        <div className="nf-left">
          <div className="nf-disc"><CdPlayer track={track} playing={playing} /></div>
          <div className="nf-t"><h2 title={track.title}>{track.title}</h2><p>{track.artist}</p></div>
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