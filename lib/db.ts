import { neon } from '@neondatabase/serverless';

type SqlTag = (strings: TemplateStringsArray, ...values: any[]) => Promise<any[]>;

type Store = {
  seq: { users: number; playlists: number; playlist_tracks: number; history: number };
  users: Array<{
    id: number;
    email: string;
    username: string;
    password_hash: string;
    avatar: string | null;
    display_name: string | null;
    created_at: string;
  }>;
  playlists: Array<{
    id: number;
    user_id: number;
    name: string;
    cover: string | null;
    created_at: string;
  }>;
  playlist_tracks: Array<{
    id: number;
    playlist_id: number;
    video_id: string;
    title: string;
    artist: string;
    thumb: string;
    duration: number;
    added_at: string;
  }>;
  likes: Array<{
    user_id: number;
    video_id: string;
    title: string;
    artist: string;
    thumb: string;
    duration: number;
    created_at: string;
  }>;
  queue: Map<number, { user_id: number; items: any[]; idx: number; pos: number }>;
  history: Array<{
    id: number;
    user_id: number;
    video_id: string;
    title: string;
    artist: string;
    seconds: number;
    played_at: string;
  }>;
};

function getStore(): Store {
  const g = globalThis as any;
  if (!g.__vibeHaiMockStore) {
    g.__vibeHaiMockStore = {
      seq: { users: 0, playlists: 0, playlist_tracks: 0, history: 0 },
      users: [],
      playlists: [],
      playlist_tracks: [],
      likes: [],
      queue: new Map(),
      history: [],
    } satisfies Store;
  }
  return g.__vibeHaiMockStore as Store;
}

function createMockSql(): SqlTag {
  console.warn('[AI Studio] DATABASE_URL not set — using in-memory database mock');

  return async (strings: TemplateStringsArray, ...values: any[]) => {
    const store = getStore();
    const q = strings.join(' ').replace(/\s+/g, ' ').trim();

    // --- users ---
    if (q.startsWith('SELECT id,username,email,avatar,display_name FROM users WHERE id=')) {
      const uid = Number(values[0]);
      const u = store.users.find((x) => x.id === uid);
      return u ? [{ id: u.id, username: u.username, email: u.email, avatar: u.avatar, display_name: u.display_name }] : [];
    }
    if (q.startsWith('SELECT * FROM users WHERE email=') && q.includes('OR username=')) {
      const k = String(values[0]);
      return store.users.filter((x) => x.email === k || x.username === k).map((u) => ({ ...u }));
    }
    if (q.startsWith('SELECT * FROM users WHERE id=')) {
      const uid = Number(values[0]);
      return store.users.filter((x) => x.id === uid).map((u) => ({ ...u }));
    }
    if (q.startsWith('SELECT password_hash FROM users WHERE id=')) {
      const uid = Number(values[0]);
      const u = store.users.find((x) => x.id === uid);
      return u ? [{ password_hash: u.password_hash }] : [];
    }
    if (q.startsWith('SELECT 1 FROM users WHERE email=') && q.includes('OR username=')) {
      const [e, un] = values;
      return store.users.some((x) => x.email === e || x.username === un) ? [{ '?column?': 1 }] : [];
    }
    if (q.startsWith('SELECT 1 FROM users WHERE username=') && q.includes('AND id<>')) {
      const un = String(values[0]);
      const uid = Number(values[1]);
      return store.users.some((x) => x.username === un && x.id !== uid) ? [{ '?column?': 1 }] : [];
    }
    if (q.startsWith('SELECT 1 FROM users WHERE email=') && q.includes('AND id<>')) {
      const e = String(values[0]);
      const uid = Number(values[1]);
      return store.users.some((x) => x.email === e && x.id !== uid) ? [{ '?column?': 1 }] : [];
    }
    if (q.startsWith('INSERT INTO users(email,username,password_hash)')) {
      const [email, username, password_hash] = values;
      const id = ++store.seq.users;
      store.users.push({
        id,
        email: String(email),
        username: String(username),
        password_hash: String(password_hash),
        avatar: null,
        display_name: null,
        created_at: new Date().toISOString(),
      });
      return [{ id }];
    }
    if (q.startsWith('UPDATE users SET ')) {
      const [val, uidRaw] = values;
      const u = store.users.find((x) => x.id === Number(uidRaw));
      if (u) {
        if (q.includes('password_hash=')) u.password_hash = String(val);
        else if (q.includes('username=')) u.username = String(val);
        else if (q.includes('email=')) u.email = String(val);
        else if (q.includes('display_name=')) u.display_name = val ?? null;
        else if (q.includes('avatar=')) u.avatar = val ?? null;
      }
      return [];
    }
    if (q.startsWith('DELETE FROM users WHERE id=')) {
      const uid = Number(values[0]);
      const pids = new Set(store.playlists.filter((p) => p.user_id === uid).map((p) => p.id));
      store.users = store.users.filter((u) => u.id !== uid);
      store.playlists = store.playlists.filter((p) => p.user_id !== uid);
      store.playlist_tracks = store.playlist_tracks.filter((t) => !pids.has(t.playlist_id));
      store.likes = store.likes.filter((l) => l.user_id !== uid);
      store.queue.delete(uid);
      store.history = store.history.filter((h) => h.user_id !== uid);
      return [];
    }

    // --- playlists ---
    if (q.startsWith('SELECT p.id,p.name,p.cover,')) {
      const uid = Number(values[0]);
      return store.playlists
        .filter((p) => p.user_id === uid)
        .sort((a, b) => b.id - a.id)
        .map((p) => {
          const tracks = store.playlist_tracks.filter((t) => t.playlist_id === p.id).sort((a, b) => a.id - b.id);
          return {
            id: p.id,
            name: p.name,
            cover: p.cover,
            first_thumb: tracks[0]?.thumb ?? null,
            count: tracks.length,
            secs: tracks.reduce((s, t) => s + (t.duration || 0), 0),
          };
        });
    }
    if (q.startsWith('INSERT INTO playlists(user_id,name,cover)')) {
      const [uid, name, cover] = values;
      const id = ++store.seq.playlists;
      store.playlists.push({
        id,
        user_id: Number(uid),
        name: String(name),
        cover: cover ?? null,
        created_at: new Date().toISOString(),
      });
      return [{ id }];
    }
    if (q.startsWith('SELECT id,name,cover FROM playlists WHERE id=')) {
      const pid = Number(values[0]);
      const uid = Number(values[1]);
      const p = store.playlists.find((x) => x.id === pid && x.user_id === uid);
      return p ? [{ id: p.id, name: p.name, cover: p.cover }] : [];
    }
    if (q.startsWith('SELECT 1 FROM playlists WHERE id=')) {
      const pid = Number(values[0]);
      const uid = Number(values[1]);
      return store.playlists.some((x) => x.id === pid && x.user_id === uid) ? [{ '?column?': 1 }] : [];
    }
    if (q.startsWith('UPDATE playlists SET ')) {
      const [val, pidRaw, uidRaw] = values;
      const p = store.playlists.find((x) => x.id === Number(pidRaw) && x.user_id === Number(uidRaw));
      if (p) {
        if (q.includes('SET name=')) p.name = String(val);
        else if (q.includes('SET cover=')) p.cover = val ?? null;
      }
      return [];
    }
    if (q.startsWith('DELETE FROM playlists WHERE id=')) {
      const pid = Number(values[0]);
      const uid = Number(values[1]);
      const idx = store.playlists.findIndex((x) => x.id === pid && x.user_id === uid);
      if (idx !== -1) {
        store.playlists.splice(idx, 1);
        store.playlist_tracks = store.playlist_tracks.filter((t) => t.playlist_id !== pid);
      }
      return [];
    }

    // --- playlist_tracks ---
    if (q.startsWith('SELECT id AS row, video_id AS id, title, artist, thumb, duration, added_at AS added FROM playlist_tracks')) {
      const pid = Number(values[0]);
      return store.playlist_tracks
        .filter((t) => t.playlist_id === pid)
        .sort((a, b) => a.id - b.id)
        .map((t) => ({
          row: t.id,
          id: t.video_id,
          title: t.title,
          artist: t.artist,
          thumb: t.thumb,
          duration: t.duration,
          added: t.added_at,
        }));
    }
    if (q.startsWith('INSERT INTO playlist_tracks(playlist_id,video_id,title,artist,thumb,duration)')) {
      const pid = Number(values[0]);
      const maxList = Number(values[7] ?? 500);
      const count = store.playlist_tracks.filter((t) => t.playlist_id === pid).length;
      if (count >= maxList) return [];
      const id = ++store.seq.playlist_tracks;
      store.playlist_tracks.push({
        id,
        playlist_id: pid,
        video_id: String(values[1]),
        title: String(values[2]),
        artist: String(values[3] || ''),
        thumb: String(values[4] || ''),
        duration: Number(values[5]) || 0,
        added_at: new Date().toISOString(),
      });
      return [{ id }];
    }
    if (q.startsWith('DELETE FROM playlist_tracks WHERE id=')) {
      const row = Number(values[0]);
      const pid = Number(values[1]);
      store.playlist_tracks = store.playlist_tracks.filter((t) => !(t.id === row && t.playlist_id === pid));
      return [];
    }

    // --- likes ---
    if (q.startsWith('SELECT * FROM likes WHERE user_id=')) {
      const uid = Number(values[0]);
      return store.likes
        .filter((l) => l.user_id === uid)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((l) => ({ ...l }));
    }
    if (q.startsWith('SELECT video_id AS id, title, artist FROM likes WHERE user_id=')) {
      const uid = Number(values[0]);
      return store.likes
        .filter((l) => l.user_id === uid)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 40)
        .map((l) => ({ id: l.video_id, title: l.title, artist: l.artist }));
    }
    if (q.startsWith('INSERT INTO likes(')) {
      const [uid, vid, title, artist, thumb, duration] = values;
      const exists = store.likes.some((l) => l.user_id === Number(uid) && l.video_id === String(vid));
      if (!exists) {
        store.likes.push({
          user_id: Number(uid),
          video_id: String(vid),
          title: String(title || ''),
          artist: String(artist || ''),
          thumb: String(thumb || ''),
          duration: Number(duration) || 0,
          created_at: new Date().toISOString(),
        });
      }
      return [];
    }
    if (q.startsWith('DELETE FROM likes WHERE user_id=')) {
      const uid = Number(values[0]);
      const vid = String(values[1]);
      store.likes = store.likes.filter((l) => !(l.user_id === uid && l.video_id === vid));
      return [];
    }

    // --- queue ---
    if (q.startsWith('SELECT items,idx,COALESCE(pos,0) AS pos FROM queue WHERE user_id=')) {
      const row = store.queue.get(Number(values[0]));
      return row ? [{ items: row.items, idx: row.idx, pos: row.pos }] : [];
    }
    if (q.startsWith('INSERT INTO queue(user_id,items,idx,pos)')) {
      const uid = Number(values[0]);
      const rawItems = values[1];
      const items = typeof rawItems === 'string' ? JSON.parse(rawItems) : Array.isArray(rawItems) ? rawItems : [];
      store.queue.set(uid, {
        user_id: uid,
        items,
        idx: Number(values[2]) || 0,
        pos: Number(values[3]) || 0,
      });
      return [];
    }
    if (q.startsWith('UPDATE queue SET pos=')) {
      const [pos, uid, idx] = values;
      const row = store.queue.get(Number(uid));
      if (row && row.idx === Number(idx)) row.pos = Number(pos) || 0;
      return [];
    }

    // --- history / stats / recommend ---
    if (q.startsWith('INSERT INTO history(')) {
      const [uid, vid, title, artist, seconds] = values;
      store.history.push({
        id: ++store.seq.history,
        user_id: Number(uid),
        video_id: String(vid || ''),
        title: String(title || ''),
        artist: String(artist || ''),
        seconds: Number(seconds) || 30,
        played_at: new Date().toISOString(),
      });
      return [];
    }
    if (q.startsWith('DELETE FROM history WHERE user_id=')) {
      const uid = Number(values[0]);
      store.history = store.history.filter((h) => h.user_id !== uid);
      return [];
    }
    if (q.startsWith('SELECT COALESCE(SUM(seconds),0)::int s, COUNT(*)::int plays FROM history')) {
      const uid = Number(values[0]);
      const since = String(values[1]);
      const rows = store.history.filter((h) => h.user_id === uid && h.played_at >= since);
      return [{ s: rows.reduce((a, r) => a + r.seconds, 0), plays: rows.length }];
    }
    if (q.startsWith('SELECT video_id id, MAX(title) title, MAX(artist) artist, COUNT(*)::int plays FROM history')) {
      const uid = Number(values[0]);
      const since = String(values[1]);
      const byId = new Map<string, { id: string; title: string; artist: string; plays: number }>();
      for (const h of store.history) {
        if (h.user_id !== uid || h.played_at < since) continue;
        const cur = byId.get(h.video_id) || { id: h.video_id, title: h.title, artist: h.artist, plays: 0 };
        cur.title = h.title || cur.title;
        cur.artist = h.artist || cur.artist;
        cur.plays += 1;
        byId.set(h.video_id, cur);
      }
      return [...byId.values()].sort((a, b) => b.plays - a.plays).slice(0, 5);
    }
    if (q.startsWith('SELECT artist, COUNT(*)::int plays FROM history')) {
      const uid = Number(values[0]);
      const since = String(values[1]);
      const byArtist = new Map<string, number>();
      for (const h of store.history) {
        if (h.user_id !== uid || h.played_at < since) continue;
        byArtist.set(h.artist, (byArtist.get(h.artist) || 0) + 1);
      }
      return [...byArtist.entries()]
        .map(([artist, plays]) => ({ artist, plays }))
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 5);
    }
    if (q.startsWith('SELECT EXTRACT(HOUR FROM played_at)::int h, COUNT(*)::int c FROM history')) {
      const uid = Number(values[0]);
      const since = String(values[1]);
      const byHour = new Map<number, number>();
      for (const h of store.history) {
        if (h.user_id !== uid || h.played_at < since) continue;
        const hr = new Date(h.played_at).getUTCHours();
        byHour.set(hr, (byHour.get(hr) || 0) + 1);
      }
      return [...byHour.entries()]
        .map(([h, c]) => ({ h, c }))
        .sort((a, b) => b.c - a.c)
        .slice(0, 1);
    }
    if (q.startsWith('SELECT DISTINCT played_at::date d FROM history')) {
      const uid = Number(values[0]);
      const days = new Set<string>();
      for (const h of store.history) {
        if (h.user_id === uid) days.add(h.played_at.slice(0, 10));
      }
      return [...days].sort((a, b) => b.localeCompare(a)).map((d) => ({ d }));
    }
    if (q.startsWith('SELECT video_id AS id, MAX(title) AS title, MAX(artist) AS artist, COUNT(*)::int AS c FROM history')) {
      const uid = Number(values[0]);
      const cutoff = new Date(Date.now() - 60 * 864e5).toISOString();
      const map = new Map<string, { id: string; title: string; artist: string; c: number; last: string }>();
      for (const h of store.history) {
        if (h.user_id !== uid || h.played_at <= cutoff) continue;
        const cur = map.get(h.video_id) || { id: h.video_id, title: h.title, artist: h.artist, c: 0, last: h.played_at };
        cur.c += 1;
        if (h.played_at > cur.last) cur.last = h.played_at;
        map.set(h.video_id, cur);
      }
      return [...map.values()]
        .sort((a, b) => b.c - a.c || b.last.localeCompare(a.last))
        .slice(0, 30)
        .map(({ id, title, artist, c }) => ({ id, title, artist, c }));
    }
    if (q.startsWith('SELECT video_id AS id, MAX(title) AS title, MAX(artist) AS artist FROM history')) {
      const uid = Number(values[0]);
      const map = new Map<string, { id: string; title: string; artist: string; last: string }>();
      for (const h of store.history) {
        if (h.user_id !== uid) continue;
        const cur = map.get(h.video_id) || { id: h.video_id, title: h.title, artist: h.artist, last: h.played_at };
        if (h.played_at > cur.last) {
          cur.last = h.played_at;
          cur.title = h.title || cur.title;
          cur.artist = h.artist || cur.artist;
        }
        map.set(h.video_id, cur);
      }
      return [...map.values()]
        .sort((a, b) => b.last.localeCompare(a.last))
        .slice(0, 40)
        .map(({ id, title, artist }) => ({ id, title, artist }));
    }

    return [];
  };
}

let sqlImpl: SqlTag;
const mockSql = createMockSql();
const dbUrl = process.env.DATABASE_URL?.trim();
if (dbUrl) {
  try {
    const realSql = neon(dbUrl) as unknown as SqlTag;
    let useMock = false;
    sqlImpl = async (strings: TemplateStringsArray, ...values: any[]) => {
      if (useMock) return mockSql(strings, ...values);
      try {
        return await realSql(strings, ...values);
      } catch (e: any) {
        const msg = String(e?.message || '');
        if (
          msg.includes('Error connecting to database') ||
          msg.includes('fetch failed') ||
          e?.code === 'ENOTFOUND' ||
          e?.code === 'ECONNREFUSED'
        ) {
          console.warn('[AI Studio] Database unreachable — falling back to in-memory mock:', msg);
          useMock = true;
          return mockSql(strings, ...values);
        }
        throw e;
      }
    };
  } catch {
    sqlImpl = mockSql;
  }
} else {
  sqlImpl = mockSql;
}

export const sql: SqlTag = sqlImpl;
