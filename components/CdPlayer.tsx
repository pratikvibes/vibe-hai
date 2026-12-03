'use client';

/* A vinyl record on a turntable: black grooved disc, the song's cover as the label, a spindle,
   and a tonearm that lowers onto the record while music plays and lifts off when paused.
   Only the disc spins; the gloss stays still. Styles: "Record" in app/globals.css. */

type P = {
  track?: { id: string; title: string; thumb: string } | null;
  playing: boolean;
  // kept so existing callers keep working
  cur?: number; dur?: number; no?: number; buttons?: boolean;
  onToggle?: () => void; onPrev?: () => void; onNext?: () => void;
};

export function Tonearm() {
  return (
    <svg className="cdp-arm" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="92" cy="8" r="6.4" fill="#16161b" stroke="#fff" strokeOpacity=".28" strokeWidth=".6" />
      <g className="arm">
        <path d="M92 8 L88.5 50 Q88 62 70 74" fill="none" stroke="#000" strokeOpacity=".35" strokeWidth="2.6" strokeLinecap="round" transform="translate(.6 1.2)" />
        <path d="M92 8 L88.5 50 Q88 62 70 74" fill="none" stroke="#e9eaef" strokeWidth="1.8" strokeLinecap="round" />
        <g transform="rotate(-38 70 74)"><rect x="63" y="72" width="10.5" height="5.6" rx="1.7" fill="#1b1b21" stroke="#fff" strokeOpacity=".35" strokeWidth=".45" /></g>
        <circle cx="92" cy="8" r="3.5" fill="#fff" />
      </g>
    </svg>
  );
}

export default function CdPlayer({ track, playing }: P) {
  return (
    <div className={'cdp' + (playing ? ' on' : '') + (track ? '' : ' blank')} role="img" aria-label={track ? `Now playing: ${track.title}` : 'No record'}>
      <div className="cdp-body">
        {track && (
          <div className="cdp-disc" key={track.id}>
            <div className="cdp-spin">
              <i className="cdp-grooves" />
              <div className="cdp-art" style={{ backgroundImage: `url("${track.thumb}")` }} />
            </div>
            <i className="cdp-hub" /><i className="cdp-sheen" />
          </div>
        )}
      </div>
      {track && <Tonearm />}
    </div>
  );
}
