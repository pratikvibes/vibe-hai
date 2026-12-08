export type T = {
  id: string;
  title: string;
  artist: string;
  thumb: string;
  duration: number;
  row?: number;
  added?: string;
  auto?: boolean;
};

export type Line = { t: number; s: string };

export type Lyr = {
  lines: Line[] | null;
  plain: string | null;
  source?: string;
  shift?: number;
  sync?: 'captions' | 'captions-only' | 'estimated';
} | null;

export type AbLoop = {
  start: number | null;
  end: number | null;
  active: boolean;
};

export type User = {
  id: number;
  username: string;
  email: string;
  avatar: string | null;
  display_name: string | null;
  joined?: string | null;
};

export type PlaylistSummary = {
  id: number;
  name: string;
  cover: string | null;
  is_public: boolean;
  slug: string | null;
  owner: string;
  role: 'owner' | 'collab' | 'saved';
  first_thumb: string | null;
  count: number;
  secs: number;
};

export type PlaylistDetail = {
  id: number;
  name: string;
  cover: string | null;
  is_public: boolean;
  slug: string | null;
  role: 'owner' | 'collab' | 'viewer';
  saved: boolean;
  owner: { username: string; display_name: string | null; avatar: string | null };
  collabs: { id: number; username: string; display_name: string | null; avatar: string | null }[];
  tracks: T[];
};

export type Person = {
  id: number;
  username: string;
  display_name?: string | null;
  avatar?: string | null;
  followers?: number;
  following?: boolean;
  me?: boolean;
  joined?: string | null;
};

export const MAX_LIST = 500;
export const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'] as const;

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

export function fmtJoined(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ago(iso?: string): string {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (d < 1) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 30) return `${d} days ago`;
  if (d < 365) {
    const m = Math.floor(d / 30);
    return `${m} ${m === 1 ? 'month' : 'months'} ago`;
  }
  const y = Math.floor(d / 365);
  return `${y} ${y === 1 ? 'year' : 'years'} ago`;
}

export function totalSecs(s: number): string {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min ${s % 60} sec`;
}

export function total(tracks: T[]): string {
  return totalSecs(tracks.reduce((a, t) => a + (t.duration || 0), 0));
}

export const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;
