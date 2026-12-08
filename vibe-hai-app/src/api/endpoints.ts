import { api } from './client';
import type { Lyr, Person, PlaylistDetail, PlaylistSummary, T, User } from './types';

export const endpoints = {
  me: () => api<{ user: User | null }>('/api/auth/me'),
  login: (id: string, password: string) =>
    api<{ ok?: boolean; token?: string; user?: User }>('/api/auth/login', 'POST', { id, password }),
  signup: (email: string, username: string, password: string) =>
    api<{ ok?: boolean; token?: string; user?: User }>('/api/auth/signup', 'POST', { email, username, password }),
  logout: () => api<{ ok?: boolean }>('/api/auth/logout', 'POST'),
  version: () =>
    api<{ minVersion: string; latestVersion: string; apkUrl: string; updated: string; size: string }>('/api/app/version'),

  home: () =>
    api<{ recent: T[]; because: { seed: T; tracks: T[] } | null; daily: T[] }>('/api/home'),
  search: (q: string) => api<{ tracks: T[] }>(`/api/search?q=${encodeURIComponent(q)}`),

  likes: () => api<{ tracks: T[] }>('/api/likes'),
  like: (t: T) => api<{ ok: boolean }>('/api/likes', 'POST', t),
  unlike: (id: string) => api<{ ok: boolean }>(`/api/likes?id=${encodeURIComponent(id)}`, 'DELETE'),

  playlists: () => api<{ playlists: PlaylistSummary[] }>('/api/playlists'),
  createPlaylist: (name: string, cover: string | null) =>
    api<{ id?: number }>('/api/playlists', 'POST', { name, cover }),
  playlist: (id: number) => api<PlaylistDetail>(`/api/playlists/${id}`),
  updatePlaylist: (id: number, body: { name?: string; cover?: string | null; is_public?: boolean }) =>
    api<{ ok: boolean }>(`/api/playlists/${id}`, 'PATCH', body),
  deletePlaylist: (id: number) => api<{ ok: boolean }>(`/api/playlists/${id}`, 'DELETE'),
  addTrackToPlaylist: (id: number, t: T) => api<{ ok: boolean }>(`/api/playlists/${id}/tracks`, 'POST', t),
  removeTrackFromPlaylist: (id: number, row: number) =>
    api<{ ok: boolean }>(`/api/playlists/${id}/tracks?row=${row}`, 'DELETE'),
  reorderPlaylist: (id: number, order: number[]) =>
    api<{ ok: boolean }>(`/api/playlists/${id}/tracks`, 'PATCH', { order }),
  savePlaylist: (id: number) => api<{ ok: boolean }>(`/api/playlists/${id}/save`, 'POST'),
  unsavePlaylist: (id: number) => api<{ ok: boolean }>(`/api/playlists/${id}/save`, 'DELETE'),
  addCollab: (id: number, username: string) =>
    api<{ user?: Person }>(`/api/playlists/${id}/collabs`, 'POST', { username }),
  removeCollab: (id: number, userId: number) =>
    api<{ ok: boolean }>(`/api/playlists/${id}/collabs?user=${userId}`, 'DELETE'),
  sharedPlaylist: (slug: string) =>
    api<{ id: number; name: string; cover: string | null; slug: string; owner: any; tracks: T[] }>(`/api/shared/${encodeURIComponent(slug)}`),

  getQueue: () => api<{ items: T[]; idx: number; pos: number }>('/api/queue'),
  putQueue: (items: T[], idx: number, pos: number) =>
    api<{ ok: boolean }>('/api/queue', 'PUT', { items, idx, pos }),
  postQueuePos: (pos: number, idx: number) => api<{ ok: boolean }>('/api/queue', 'POST', { pos, idx }),

  recommend: (body: {
    seed: T;
    recent: { id: string; title: string; artist: string }[];
    intent: { id: string; title: string; artist: string; query: string; left: number } | null;
    skips: { id: string; title: string; artist: string }[];
    exclude: string[];
  }) => api<{ tracks: T[] }>('/api/recommend', 'POST', body),

  event: (body: {
    kind: 'finish' | 'skip' | 'part' | 'search' | 'like';
    id: string;
    title: string;
    artist: string;
    thumb: string;
    duration: number;
    seconds: number;
    prev: string;
    auto: boolean;
    query: string;
  }) => api<{ ok: boolean }>('/api/event', 'POST', body),

  history: (id: string, title: string, artist: string, seconds: number) =>
    api<{ ok: boolean }>('/api/history', 'POST', { id, title, artist, seconds }),

  lyrics: (t: T) =>
    api<NonNullable<Lyr>>(
      `/api/lyrics?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}&duration=${Math.round(t.duration || 0)}&id=${encodeURIComponent(t.id)}`
    ),

  stats: (range: 'all' | 'year' | 'month') =>
    api<{
      minutes: number;
      plays: number;
      tracks: { id: string; title: string; artist: string; plays: number }[];
      artists: { artist: string; plays: number }[];
      peakHour: number | null;
      streak: number;
    }>(`/api/stats?range=${range}`),

  activityCount: () => api<{ unread: number }>('/api/activity?count=1'),
  activity: () => api<{ items: any[]; unread: number }>('/api/activity'),
  markActivityRead: () => api<{ ok: boolean }>('/api/activity', 'POST'),

  people: (q: string) => api<{ people: Person[] }>(`/api/people?q=${encodeURIComponent(q)}`),
  person: (username: string) =>
    api<{ user: any; me: boolean; followers: number; following: number; is_following: boolean; playlists: any[] }>(
      `/api/people/${encodeURIComponent(username)}`
    ),
  follow: (username: string) => api<{ ok: boolean }>(`/api/people/${encodeURIComponent(username)}/follow`, 'POST'),
  unfollow: (username: string) => api<{ ok: boolean }>(`/api/people/${encodeURIComponent(username)}/follow`, 'DELETE'),
  follows: (username: string, kind: 'followers' | 'following') =>
    api<{ people: Person[] }>(`/api/people/${encodeURIComponent(username)}/follows?kind=${kind}`),

  spotifyImport: (url: string) =>
    api<{ name: string; tracks: { title: string; artist: string }[]; partial: boolean; cover: string | null }>(
      '/api/import/spotify',
      'POST',
      { url }
    ),
  importMatch: (playlistId: number, tracks: { title: string; artist: string }[]) =>
    api<{ added: number; missed: string[]; full: boolean }>('/api/import/match', 'POST', { playlistId, tracks }),

  updateAccount: (body: {
    display_name?: string;
    username?: string;
    email?: string;
    avatar?: string | null;
    current_password?: string;
    new_password?: string;
  }) => api<{ ok?: boolean; user?: User }>('/api/account', 'PATCH', body),
  deleteAccountOrHistory: (what: 'history' | 'account', password?: string) =>
    api<{ ok?: boolean }>('/api/account', 'DELETE', what === 'account' ? { what, password } : { what }),

  streamTicket: (id: string, meta?: { title?: string; artist?: string; duration?: number }) =>
    api<{ ok?: boolean; url?: string; fallbackUrl?: string | null; expiresIn?: number; code?: string; error?: string }>(
      '/api/stream/ticket',
      'POST',
      { id, title: meta?.title || '', artist: meta?.artist || '', duration: meta?.duration || 0 }
    ),

  downloadTicket: (body: {
    id: string;
    q: string;
    title: string;
    artist: string;
    duration: number;
    tags: boolean;
    fallback: boolean;
  }) =>
    api<{
      ok?: boolean;
      url?: string;
      prepareUrl?: string | null;
      primaryBase?: string | null;
      fallbackUrl?: string | null;
      provider?: string;
      expiresIn?: number;
      code?: string;
      error?: string;
    }>('/api/download/ticket', 'POST', body),

  contact: (body: { topic: string; name: string; email: string; message: string; website?: string }) =>
    api<{ ok?: boolean; id?: string | null }>('/api/contact', 'POST', body),
};
