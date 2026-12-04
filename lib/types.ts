export type T = { id: string; title: string; artist: string; thumb: string; duration: number; row?: number; added?: string; auto?: boolean };
export type Line = { t: number; s: string };
/** source = where the words came from; shift = seconds the words are moved by default when the video is a bit longer than the song (negative = later) */
export type Lyr = { lines: Line[] | null; plain: string | null; source?: string; shift?: number; sync?: 'captions' | 'captions-only' | 'estimated' } | null;

/** A playlist can hold at most this many songs (enforced again on the server). */
export const MAX_LIST = 500;

export async function api(url: string, method = 'GET', body?: any) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
    if (r.status === 401 && !url.startsWith('/api/auth/')) { window.location.reload(); return { error: 'Please log in' } as any; }
    return await r.json();
  } catch { return { error: 'Network problem, try again' } as any; } finally { clearTimeout(to); }
}

export const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function ago(iso?: string) {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (d < 1) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 30) return `${d} days ago`;
  if (d < 365) { const m = Math.floor(d / 30); return `${m} ${m === 1 ? 'month' : 'months'} ago`; }
  const y = Math.floor(d / 365); return `${y} ${y === 1 ? 'year' : 'years'} ago`;
}

/** 3725 -> "1 hr 2 min", 200 -> "3 min 20 sec" (like Spotify) */
export function totalSecs(s: number) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min ${s % 60} sec`;
}
export function total(tracks: T[]) { return totalSecs(tracks.reduce((a, t) => a + (t.duration || 0), 0)); }
