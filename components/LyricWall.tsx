'use client';
import { useEffect, useState } from 'react';

/* Login brand panel: a big vinyl half off the left edge, spinning like a wheel, and a "lyrics wall" that
   scrolls like synced lyrics (the line being sung glows in the brand gradient). Purely decorative. */
const LINES = ['Shape of you, a melody on repeat', 'Dancing slow beneath the neon glow', 'Two hearts keeping time to the beat', 'Pull me closer, let the rhythm show', 'Every move says what words can\u2019t say', 'Lost in the groove, we\u2019re finding our way', 'Spin me round till the morning light', 'Feel the bass in your heartbeat tonight', 'Turn it up and let the night play on', 'One more song before the dawn',
  'Music heals everything', 'Dream a little louder'];
const N = LINES.length;
const OPACITY = [1, 0.32, 0.2, 0.13, 0.08, 0.04, 0]; // by distance from the line being sung; the outermost pair is invisible so lines slide in and out unseen

export default function LyricWall() {
  const [n, setN] = useState(2);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') setN((x) => x + 1); }, 3200);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <div className="wcd" aria-hidden="true"><i className="wcd-sheen" /><i className="wcd-label" /></div>
      <div className="wall-lines" aria-hidden="true">
        <div className="wall-flat">
          {[-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((d) => {
            const k = n + d, text = LINES[((k % N) + N) % N];
            return (
              <p key={k} className={'wl' + (d === 0 ? ' on' : '')} style={{ '--d': d, '--o': OPACITY[Math.abs(d)] } as React.CSSProperties}>
                <span>{text}</span><b>{text}</b>
              </p>
            );
          })}
        </div>
      </div>
    </>
  );
}