'use client';

/* A realistic CD: the song's cover printed on a disc with fine grooves, a clear plastic hub ring and a
   real hole in the middle. Only the printed disc spins (while music plays); the light reflections stay
   still, like on a real disc. Controls live in the player bar. Styles: "CD" in app/globals.css. */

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
              <i className="cdp-grooves" />
            </div>
            <i className="cdp-ring" /><i className="cdp-hub" /><i className="cdp-sheen" />
          </div>
        )}
      </div>
    </div>
  );
}