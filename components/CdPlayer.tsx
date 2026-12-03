'use client';

/* A plain, classic CD: silver disc, the song's cover printed on it, a centre hub.
   It spins while music plays. Controls live in the player bar, not here.
   Styles: "classic CD" in app/globals.css. */

type P = {
  track?: { id: string; title: string; thumb: string } | null;
  playing: boolean;
  // kept so existing callers keep working; the classic CD doesn't use them
  cur?: number; dur?: number; no?: number; buttons?: boolean;
  onToggle?: () => void; onPrev?: () => void; onNext?: () => void;
};

export default function CdPlayer({ track, playing }: P) {
  return (
    <div className={'cdp' + (playing ? ' on' : '') + (track ? '' : ' blank')} role="img" aria-label={track ? `Now playing: ${track.title}` : 'No disc'}>
      <div className="cdp-body">
        {track && (
          <div className="cdp-disc" key={track.id}>
            <div className="cdp-spin">
              <div className="cdp-art" style={{ backgroundImage: `url("${track.thumb}")` }} />
              <i className="cdp-ring" /><i className="cdp-hub" />
            </div>
            <i className="cdp-sheen" />
          </div>
        )}
      </div>
    </div>
  );
}