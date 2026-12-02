export type T = { id: string; title: string; artist: string; thumb: string; duration: number; row?: number; added?: string; auto?: boolean };
export type Line = { t: number; s: string };
export type Lyr = { lines: Line[] | null; plain: string | null } | null;

/** A playlist can hold at most this many songs (enforced again on the server). */
export const MAX_LIST = 500;

export async function api(url: string, method = 'GET', body?: any) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && !url.startsWith('/api/auth/')) { window.location.reload(); return { error: 'Please log in' } as any; }
  return r.json();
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

export function total(tracks: T[]) {
  const s = tracks.reduce((a, t) => a + (t.duration || 0), 0);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min ${s % 60} sec`;
}
