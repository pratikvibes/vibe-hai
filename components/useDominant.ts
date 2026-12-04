'use client';
import { useEffect, useState } from 'react';

/* Picks the main colour of a cover picture (like Spotify's playlist header).
   Returns undefined while it is still working, null when there is no picture or the browser would not let us read it,
   otherwise "r,g,b". Uploaded covers are data: URLs (always readable); YouTube thumbnails need the image host to allow it. */
const memo = new Map<string, string | null>();

function pick(img: HTMLImageElement): string | null {
  const S = 40, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return null;
  x.drawImage(img, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data; // throws if the image is cross-origin without permission
  const bins = new Map<number, { n: number; r: number; g: number; b: number; w: number }>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx < 28 || mn > 232) continue;                  // pure black / white backgrounds say nothing about the cover
    const sat = mx ? (mx - mn) / mx : 0;
    const k = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5); // 8 levels per channel
    const w = 0.35 + sat * 1.4;                          // colourful pixels count more than grey ones
    const e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0, w: 0 };
    e.n++; e.r += r * w; e.g += g * w; e.b += b * w; e.w += w; bins.set(k, e);
  }
  let e: { n: number; r: number; g: number; b: number; w: number } | null = null, bs = 0;
  for (const x of Array.from(bins.values())) { const sc = x.w * Math.sqrt(x.n); if (sc > bs) { bs = sc; e = x; } }
  if (!e) return null;
  let r = e.r / e.w, g = e.g / e.w, b = e.b / e.w;
  const mx = Math.max(r, g, b);
  if (mx > 190) { const f = 190 / mx; r *= f; g *= f; b *= f; }          // not too bright: the white title must stay readable
  if (mx < 70) { const f = 70 / Math.max(mx, 1); r = Math.min(255, r * f); g = Math.min(255, g * f); b = Math.min(255, b * f); }
  return `${Math.round(r)},${Math.round(g)},${Math.round(b)}`;
}

export function useDominant(src?: string | null): string | null | undefined {
  const [v, setV] = useState<string | null | undefined>(() => (src ? memo.get(src) : null));
  useEffect(() => {
    if (!src) { setV(null); return; }
    if (memo.has(src)) { setV(memo.get(src)); return; }
    setV(undefined);
    let live = true;
    const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
    img.onload = () => { let c: string | null = null; try { c = pick(img); } catch { c = null; } memo.set(src, c); if (live) setV(c); };
    img.onerror = () => { memo.set(src, null); if (live) setV(null); };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  return v;
}
