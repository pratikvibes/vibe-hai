'use client';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import { Controls, Seek } from './Player';
import { LyricLines } from './Panels';

/* Desktop full-screen player: record + title on the left, synced lyrics on the right,
   and the song's cover, heavily blurred, as the backdrop. */
export default function NowFull(p: any) {
  const { track, playing, cur, dur, lyr, offset, liked } = p;
  return (
    <section className="nf" role="dialog" aria-modal="true" aria-label="Now playing, full screen">
      <div className="nf-bg" key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} aria-hidden="true" />
      <div className="nf-shade" aria-hidden="true" />
      <button className="ib lg nf-close" onClick={p.onClose} aria-label="Close full screen"><Icon n="x" size={24} /></button>

      <div className="nf-left">
        <div className="nf-disc"><CdPlayer track={track} playing={playing} /></div>
        <div className="nf-meta">
          <div className="nf-t"><h2 title={track.title}>{track.title}</h2><p>{track.artist}</p></div>
          <button className={'ib lg heart' + (liked ? ' on' : '')} onClick={p.onLike} aria-label={liked ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked}><Icon n={liked ? 'check' : 'plus'} size={26} /></button>
        </div>
        <div className="nf-ctl">
          <Seek cur={cur} dur={dur} onSeek={p.onSeek} onSeekBy={p.onSeekBy} />
          <Controls playing={playing} shuffle={p.shuffle} repeat={p.repeat} onToggle={p.onToggle} onPrev={p.onPrev} onNext={p.onNext} onShuffle={p.onShuffle} onRepeat={p.onRepeat} />
        </div>
      </div>

      <div className="nf-right" aria-label="Lyrics">
        <LyricLines lyr={lyr} cur={cur} offset={offset} onSeek={p.onLyricSeek} />
      </div>
    </section>
  );
}
