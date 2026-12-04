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

export type User = {
  id: number;
  username: string;
  email: string;
  avatar: string | null;
  display_name: string | null;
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
};

export const MAX_LIST = 500;
export const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'] as const;

export const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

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
