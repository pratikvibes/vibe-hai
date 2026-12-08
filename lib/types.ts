export type T = { id: string; title: string; artist: string; thumb: string; duration: number; row?: number; added?: string; auto?: boolean };
export type Line = { t: number; s: string };
/** source = where the words came from; shift = seconds the words are moved by default when the video is a bit longer than the song (negative = later) */
export type Lyr = { lines: Line[] | null; plain: string | null; source?: string; shift?: number; sync?: 'captions' | 'captions-only' | 'estimated' } | null;

/** A playlist can hold at most this many songs (enforced again on the server). */
export const MAX_LIST = 500;

/* A 401 used to reload the whole page, which killed the music (a one-off 401 can happen on a cold server or a
   fast page switch). Now: re-check the session quietly. Only when you really are logged out do we go to the login page;
   otherwise the request is tried once more and, if it still fails, an error is returned and the page (and the song) stays. */
let checking: Promise<boolean> | null = null;
function sessionAlive(): Promise<boolean> {
  if (!checking) {
    checking = fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).then((d) => !!d.user).catch(() => true) // network trouble is not a logout
      .finally(() => { setTimeout(() => { checking = null; }, 1500); });
  }
  return checking;
}

export async function api(url: string, method = 'GET', body?: any, retried = false): Promise<any> {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
    if (r.status === 401 && !url.startsWith('/api/auth/')) {
      clearTimeout(to);
      if (!(await sessionAlive())) {
        window.location.assign('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        return { error: 'Please log in' } as any;
      }
      if (!retried) return api(url, method, body, true);
      return { error: 'Please try again' } as any;
    }
    return await r.json();
  } catch { return { error: 'Network problem, try again' } as any; } finally { clearTimeout(to); }
}

export const fmt = (s: number) => {
  const v = Math.max(0, Number.isFinite(s) ? s : 0);
  return `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
};

export function parseTime(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const parts = s.split(':');
  if (parts.length === 2 || parts.length === 3) {
    if (parts.some((p, i) => !/^\d+(?:\.\d+)?$/.test(p) || (i < parts.length - 1 && p.includes('.')))) return null;
    const nums = parts.map(Number);
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      const [m, sec] = nums;
      if (sec >= 60) return null;
      return m * 60 + sec;
    }
    const [h, m, sec] = nums;
    if (m >= 60 || sec >= 60) return null;
    return h * 3600 + m * 60 + sec;
  }
  return null;
}

export function ago(iso?: string) {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (d < 1) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 30) return `${d} days ago`;
  if (d < 365) { const m = Math.floor(d / 30); return `${m} ${m === 1 ? 'month' : 'months'} ago`; }
  const y = Math.floor(d / 365); return `${y} ${y === 1 ? 'year' : 'years'} ago`;
}

export function fmtJoined(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** 3725 -> "1 hr 2 min", 200 -> "3 min 20 sec" (like Spotify) */
export function totalSecs(s: number) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min ${s % 60} sec`;
}
export function total(tracks: T[]) { return totalSecs(tracks.reduce((a, t) => a + (t.duration || 0), 0)); }
