import { neon } from '@neondatabase/serverless';

type Row = Record<string, any>;

interface MemStore {
  seq: { users: number; playlists: number; playlist_tracks: number; history: number; events: number; activity: number };
  users: Row[];
  playlists: Row[];
  playlist_tracks: Row[];
  playlist_collabs: Row[];
  playlist_saves: Row[];
  likes: Row[];
  queue: Row[];
  history: Row[];
  follows: Row[];
  activity: Row[];
  songs: Row[];
  events: Row[];
  song_links: Row[];
  lyrics_cache: Row[];
}

const g = globalThis as unknown as { __vhMemDb?: MemStore };

function getStore(): MemStore {
  if (!g.__vhMemDb) {
    g.__vhMemDb = {
      seq: { users: 1, playlists: 1, playlist_tracks: 1, history: 1, events: 1, activity: 1 },
      users: [],
      playlists: [],
      playlist_tracks: [],
      playlist_collabs: [],
      playlist_saves: [],
      likes: [],
      queue: [],
      history: [],
      follows: [],
      activity: [],
      songs: [],
      events: [],
      song_links: [],
      lyrics_cache: [],
    };
  }
  return g.__vhMemDb;
}

function normSql(strings: TemplateStringsArray) {
  return strings.join(' ? ').replace(/\s+/g, ' ').trim();
}

function likeMatch(val: any, pattern: any) {
  const s = String(val ?? '').toLowerCase();
  const p = String(pattern ?? '').toLowerCase();
  const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\%/g, '%').replace(/\\_/g, '_');
  // handle SQL % and _ wildcards when not escaped
  let rx = '^';
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '\\' && i + 1 < p.length) {
      rx += p[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i++;
    } else if (p[i] === '%') {
      rx += '.*';
    } else if (p[i] === '_') {
      rx += '.';
    } else {
      rx += p[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  rx += '$';
  void esc;
  return new RegExp(rx).test(s);
}

async function mockQuery(strings: TemplateStringsArray, ...vals: any[]): Promise<any[]> {
  const db = getStore();
  const q = normSql(strings);
  const ql = q.toLowerCase();

  // --- USERS / AUTH ---
  if (ql.startsWith('select * from users where email=') && ql.includes('or username=')) {
    const [k] = vals;
    return db.users.filter((u) => u.email === k || u.username === k);
  }
  if (ql.startsWith('select 1 from users where email=') && ql.includes('or username=')) {
    const [e, u] = vals;
    return db.users.some((x) => x.email === e || x.username === u) ? [{ '?column?': 1 }] : [];
  }
  if (ql.startsWith('insert into users(email,username,password_hash)')) {
    const [email, username, password_hash] = vals;
    const id = db.seq.users++;
    db.users.push({
      id,
      email,
      username,
      password_hash,
      avatar: null,
      display_name: null,
      activity_seen: new Date().toISOString(),
      created_at: new Date().toISOString(),
    });
    return [{ id }];
  }
  if (ql.startsWith('select id,username,email,avatar,display_name from users where id=')) {
    const [id] = vals;
    return db.users
      .filter((u) => u.id === id)
      .map(({ id: uid, username, email, avatar, display_name }) => ({ id: uid, username, email, avatar, display_name }));
  }
  if (ql.startsWith('select * from users where id=')) {
    const [id] = vals;
    return db.users.filter((u) => u.id === id);
  }
  if (ql.startsWith('select password_hash from users where id=')) {
    const [id] = vals;
    return db.users.filter((u) => u.id === id).map((u) => ({ password_hash: u.password_hash }));
  }
  if (ql.startsWith('update users set password_hash=')) {
    const [password_hash, id] = vals;
    const u = db.users.find((x) => x.id === id);
    if (u) u.password_hash = password_hash;
    return [];
  }
  if (ql.startsWith('select 1 from users where username=') && ql.includes('and id<>')) {
    const [username, id] = vals;
    return db.users.some((x) => x.username === username && x.id !== id) ? [{ '?column?': 1 }] : [];
  }
  if (ql.startsWith('update users set username=')) {
    const [username, id] = vals;
    const u = db.users.find((x) => x.id === id);
    if (u) u.username = username;
    return [];
  }
  if (ql.startsWith('select 1 from users where email=') && ql.includes('and id<>')) {
    const [email, id] = vals;
    return db.users.some((x) => x.email === email && x.id !== id) ? [{ '?column?': 1 }] : [];
  }
  if (ql.startsWith('update users set email=')) {
    const [email, id] = vals;
    const u = db.users.find((x) => x.id === id);
    if (u) u.email = email;
    return [];
  }
  if (ql.startsWith('update users set display_name=')) {
    const [display_name, id] = vals;
    const u = db.users.find((x) => x.id === id);
    if (u) u.display_name = display_name;
    return [];
  }
  if (ql.startsWith('update users set avatar=')) {
    const [avatar, id] = vals;
    const u = db.users.find((x) => x.id === id);
    if (u) u.avatar = avatar;
    return [];
  }
  if (ql.startsWith('update users set activity_seen=now()')) {
    const [id] = vals;
    const u = db.users.find((x) => x.id === id);
    if (u) u.activity_seen = new Date().toISOString();
    return [];
  }
  if (ql.startsWith('delete from users where id=')) {
    const [id] = vals;
    db.users = db.users.filter((u) => u.id !== id);
    const ownedPids = new Set(db.playlists.filter((p) => p.user_id === id).map((p) => p.id));
    db.playlists = db.playlists.filter((p) => p.user_id !== id);
    db.playlist_tracks = db.playlist_tracks.filter((t) => !ownedPids.has(t.playlist_id));
    db.playlist_collabs = db.playlist_collabs.filter((c) => c.user_id !== id && !ownedPids.has(c.playlist_id));
    db.playlist_saves = db.playlist_saves.filter((s) => s.user_id !== id && !ownedPids.has(s.playlist_id));
    db.likes = db.likes.filter((l) => l.user_id !== id);
    db.queue = db.queue.filter((x) => x.user_id !== id);
    db.history = db.history.filter((h) => h.user_id !== id);
    db.follows = db.follows.filter((f) => f.follower_id !== id && f.following_id !== id);
    db.activity = db.activity.filter((a) => a.user_id !== id);
    return [];
  }

  // --- PEOPLE / FOLLOWS ---
  if (ql.includes('from users u order by (u.id=') && ql.includes('as me')) {
    const [uid] = vals;
    return [...db.users]
      .sort((a, b) => {
        const am = a.id === uid ? 1 : 0;
        const bm = b.id === uid ? 1 : 0;
        if (am !== bm) return am - bm;
        return b.id - a.id;
      })
      .slice(0, 20)
      .map((u) => ({
        id: u.id,
        username: u.username,
        display_name: u.display_name,
        avatar: u.avatar,
        joined: u.created_at,
        me: u.id === uid,
        followers: db.follows.filter((f) => f.following_id === u.id).length,
        following: db.follows.some((f) => f.follower_id === uid && f.following_id === u.id),
      }));
  }
  if (ql.includes('from users u where') && ql.includes('like')) {
    const [uid, _uid2, has1, has2, _uid3, exact, starts] = vals;
    return db.users
      .filter((u) => likeMatch(u.username, has1) || likeMatch(u.display_name || '', has2))
      .sort((a, b) => {
        const am = a.id === uid ? 1 : 0;
        const bm = b.id === uid ? 1 : 0;
        if (am !== bm) return am - bm;
        const ae = a.username.toLowerCase() === exact ? 1 : 0;
        const be = b.username.toLowerCase() === exact ? 1 : 0;
        if (ae !== be) return be - ae;
        const as = likeMatch(a.username, starts) ? 1 : 0;
        const bs = likeMatch(b.username, starts) ? 1 : 0;
        if (as !== bs) return bs - as;
        return a.username.localeCompare(b.username);
      })
      .slice(0, 20)
      .map((u) => ({
        id: u.id,
        username: u.username,
        display_name: u.display_name,
        avatar: u.avatar,
        joined: u.created_at,
        me: u.id === uid,
        followers: db.follows.filter((f) => f.following_id === u.id).length,
        following: db.follows.some((f) => f.follower_id === uid && f.following_id === u.id),
      }));
  }
  if (ql.startsWith('select id,username,display_name,avatar,created_at from users where lower(username)=')) {
    const [uname] = vals;
    return db.users.filter((u) => u.username.toLowerCase() === String(uname).toLowerCase());
  }
  if (ql.startsWith('select id,username,display_name,avatar from users where lower(username)=')) {
    const [uname] = vals;
    return db.users
      .filter((u) => u.username.toLowerCase() === String(uname).toLowerCase())
      .map(({ id, username, display_name, avatar }) => ({ id, username, display_name, avatar }));
  }
  if (ql.startsWith('select id from users where lower(username)=')) {
    const [uname] = vals;
    return db.users.filter((u) => u.username.toLowerCase() === String(uname).toLowerCase()).map((u) => ({ id: u.id }));
  }
  if (ql.includes('as followers') && ql.includes('as is_following')) {
    const [id1, id2, uid, id3] = vals;
    return [
      {
        followers: db.follows.filter((f) => f.following_id === id1).length,
        following: db.follows.filter((f) => f.follower_id === id2).length,
        is_following: db.follows.some((f) => f.follower_id === uid && f.following_id === id3),
      },
    ];
  }
  if (ql.includes('as followers') && ql.includes('as following') && !ql.includes('is_following')) {
    const [id1, id2] = vals;
    return [
      {
        followers: db.follows.filter((f) => f.following_id === id1).length,
        following: db.follows.filter((f) => f.follower_id === id2).length,
      },
    ];
  }
  if (ql.startsWith('insert into follows(')) {
    const [follower_id, following_id] = vals;
    if (db.follows.some((f) => f.follower_id === follower_id && f.following_id === following_id)) return [];
    db.follows.push({ follower_id, following_id, created_at: new Date().toISOString() });
    return [{ '?column?': 1 }];
  }
  if (ql.startsWith('delete from follows where follower_id=')) {
    const [follower_id, following_id] = vals;
    db.follows = db.follows.filter((f) => !(f.follower_id === follower_id && f.following_id === following_id));
    return [];
  }
  if (ql.includes('from follows f join users u on u.id=f.follower_id where f.following_id=')) {
    const [uid1, uid2, target] = vals;
    return db.follows
      .filter((f) => f.following_id === target)
      .slice(-200)
      .reverse()
      .map((f) => {
        const u = db.users.find((x) => x.id === f.follower_id);
        if (!u) return null;
        return {
          id: u.id,
          username: u.username,
          display_name: u.display_name,
          avatar: u.avatar,
          me: u.id === uid1,
          following: db.follows.some((x) => x.follower_id === uid2 && x.following_id === u.id),
        };
      })
      .filter(Boolean);
  }
  if (ql.includes('from follows f join users u on u.id=f.following_id where f.follower_id=')) {
    const [uid1, uid2, target] = vals;
    return db.follows
      .filter((f) => f.follower_id === target)
      .slice(-200)
      .reverse()
      .map((f) => {
        const u = db.users.find((x) => x.id === f.following_id);
        if (!u) return null;
        return {
          id: u.id,
          username: u.username,
          display_name: u.display_name,
          avatar: u.avatar,
          me: u.id === uid1,
          following: db.follows.some((x) => x.follower_id === uid2 && x.following_id === u.id),
        };
      })
      .filter(Boolean);
  }

  // --- PLAYLISTS ---
  if (ql.includes('from playlists p join users u on u.id=p.user_id') && ql.includes('as role')) {
    const uid = vals[0];
    return db.playlists
      .filter(
        (p) =>
          p.user_id === uid ||
          db.playlist_collabs.some((c) => c.playlist_id === p.id && c.user_id === uid) ||
          (p.is_public && db.playlist_saves.some((s) => s.playlist_id === p.id && s.user_id === uid))
      )
      .sort((a, b) => b.id - a.id)
      .map((p) => {
        const owner = db.users.find((u) => u.id === p.user_id);
        const tracks = db.playlist_tracks.filter((t) => t.playlist_id === p.id).sort((a, b) => a.id - b.id);
        const role =
          p.user_id === uid
            ? 'owner'
            : db.playlist_collabs.some((c) => c.playlist_id === p.id && c.user_id === uid)
            ? 'collab'
            : 'saved';
        const firstThumb = tracks.find((t) => t.thumb)?.thumb || null;
        return {
          id: p.id,
          name: p.name,
          cover: p.cover,
          is_public: p.is_public,
          slug: p.slug,
          owner: owner?.username || '',
          role,
          first_thumb: firstThumb,
          count: tracks.length,
          secs: tracks.reduce((a, t) => a + (Number(t.duration) || 0), 0),
        };
      });
  }
  if (ql.includes('from playlists p join users u on u.id=p.user_id where p.id=') && ql.includes('is_collab')) {
    const [uid1, uid2, pid] = vals;
    const p = db.playlists.find((x) => x.id === Number(pid));
    if (!p) return [];
    const u = db.users.find((x) => x.id === p.user_id);
    return [
      {
        id: p.id,
        user_id: p.user_id,
        name: p.name,
        cover: p.cover,
        is_public: p.is_public,
        slug: p.slug,
        username: u?.username || '',
        display_name: u?.display_name || null,
        avatar: u?.avatar || null,
        is_collab: db.playlist_collabs.some((c) => c.playlist_id === p.id && c.user_id === uid1),
        saved: db.playlist_saves.some((s) => s.playlist_id === p.id && s.user_id === uid2),
      },
    ];
  }
  if (ql.includes('from playlists p where p.user_id=') && ql.includes('and p.is_public')) {
    const [uid] = vals;
    return db.playlists
      .filter((p) => p.user_id === uid && p.is_public)
      .sort((a, b) => b.id - a.id)
      .map((p) => {
        const tracks = db.playlist_tracks.filter((t) => t.playlist_id === p.id).sort((a, b) => a.id - b.id);
        return {
          id: p.id,
          name: p.name,
          cover: p.cover,
          slug: p.slug,
          first_thumb: tracks.find((t) => t.thumb)?.thumb || null,
          count: tracks.length,
          collabs: db.playlist_collabs.filter((c) => c.playlist_id === p.id).length,
        };
      });
  }
  if (ql.includes('from playlists p join users u on u.id=p.user_id where p.id=') && ql.includes('and p.is_public')) {
    const [id] = vals;
    const p = db.playlists.find((x) => x.id === Number(id) && x.is_public);
    if (!p) return [];
    const u = db.users.find((x) => x.id === p.user_id);
    return [{ id: p.id, name: p.name, cover: p.cover, username: u?.username || '', display_name: u?.display_name || null }];
  }
  if (ql.includes('from playlists p join users u on u.id=p.user_id where p.slug=')) {
    const [slug] = vals;
    const p = db.playlists.find((x) => x.slug === slug && x.is_public);
    if (!p) return [];
    const u = db.users.find((x) => x.id === p.user_id);
    return [{ id: p.id, name: p.name, cover: p.cover, slug: p.slug, username: u?.username || '', display_name: u?.display_name || null, avatar: u?.avatar || null }];
  }
  if (ql.startsWith('insert into playlists(user_id,name,cover)')) {
    const [user_id, name, cover] = vals;
    const id = db.seq.playlists++;
    db.playlists.push({ id, user_id, name, cover, is_public: false, slug: null, created_at: new Date().toISOString() });
    return [{ id }];
  }
  if (ql.startsWith('update playlists set name=')) {
    const [name, id] = vals;
    const p = db.playlists.find((x) => x.id === Number(id));
    if (p) p.name = name;
    return [];
  }
  if (ql.startsWith('update playlists set cover=')) {
    const [cover, id] = vals;
    const p = db.playlists.find((x) => x.id === Number(id));
    if (p) p.cover = cover;
    return [];
  }
  if (ql.startsWith('update playlists set is_public=')) {
    const [is_public, newSlug, id] = vals;
    const p = db.playlists.find((x) => x.id === Number(id));
    if (p) {
      p.is_public = is_public;
      if (!p.slug) p.slug = newSlug;
    }
    return [];
  }
  if (ql.startsWith('delete from playlists where id=')) {
    const [id] = vals;
    db.playlists = db.playlists.filter((p) => p.id !== Number(id));
    db.playlist_tracks = db.playlist_tracks.filter((t) => t.playlist_id !== Number(id));
    db.playlist_collabs = db.playlist_collabs.filter((c) => c.playlist_id !== Number(id));
    db.playlist_saves = db.playlist_saves.filter((s) => s.playlist_id !== Number(id));
    return [];
  }

  // --- PLAYLIST TRACKS ---
  if (ql.includes('from playlist_tracks where playlist_id=')) {
    const [pid] = vals;
    const tracks = db.playlist_tracks
      .filter((t) => t.playlist_id === Number(pid))
      .sort((a, b) => {
        const ap = a.pos ?? Number.MAX_SAFE_INTEGER;
        const bp = b.pos ?? Number.MAX_SAFE_INTEGER;
        return ap !== bp ? ap - bp : a.id - b.id;
      });
    if (ql.includes('id as row')) {
      return tracks.map((t) => ({
        row: t.id,
        id: t.video_id,
        title: t.title,
        artist: t.artist,
        thumb: t.thumb,
        duration: t.duration,
        added: t.added_at,
      }));
    }
    return tracks.map((t) => ({ id: t.video_id, title: t.title, artist: t.artist, thumb: t.thumb, duration: t.duration }));
  }
  if (ql.startsWith('insert into playlist_tracks(')) {
    const [playlist_id, video_id, title, artist, thumb, duration, _pid2, maxList] = vals;
    const existing = db.playlist_tracks.filter((t) => t.playlist_id === Number(playlist_id));
    if (existing.length >= Number(maxList)) return [];
    const id = db.seq.playlist_tracks++;
    db.playlist_tracks.push({
      id,
      playlist_id: Number(playlist_id),
      video_id,
      title,
      artist,
      thumb,
      duration,
      added_at: new Date().toISOString(),
      pos: null,
    });
    return [{ id }];
  }
  if (ql.startsWith('delete from playlist_tracks where id=')) {
    const [rowId, pid] = vals;
    db.playlist_tracks = db.playlist_tracks.filter((t) => !(t.id === Number(rowId) && t.playlist_id === Number(pid)));
    return [];
  }
  if (ql.startsWith('update playlist_tracks t set pos=')) {
    const [ids, pid] = vals;
    (ids as number[]).forEach((rowId, idx) => {
      const t = db.playlist_tracks.find((x) => x.id === rowId && x.playlist_id === Number(pid));
      if (t) t.pos = idx + 1;
    });
    return [];
  }

  // --- COLLABS & SAVES ---
  if (ql.includes('from playlist_collabs c join users u on u.id=c.user_id')) {
    const [pid] = vals;
    return db.playlist_collabs
      .filter((c) => c.playlist_id === Number(pid))
      .map((c) => {
        const u = db.users.find((x) => x.id === c.user_id);
        return u ? { id: u.id, username: u.username, display_name: u.display_name, avatar: u.avatar } : null;
      })
      .filter(Boolean);
  }
  if (ql.startsWith('insert into playlist_collabs(')) {
    const [playlist_id, user_id] = vals;
    if (db.playlist_collabs.some((c) => c.playlist_id === Number(playlist_id) && c.user_id === user_id)) return [];
    db.playlist_collabs.push({ playlist_id: Number(playlist_id), user_id, created_at: new Date().toISOString() });
    return [{ '?column?': 1 }];
  }
  if (ql.startsWith('delete from playlist_collabs where playlist_id=')) {
    const [pid, uid] = vals;
    db.playlist_collabs = db.playlist_collabs.filter((c) => !(c.playlist_id === Number(pid) && c.user_id === Number(uid)));
    return [];
  }
  if (ql.startsWith('insert into playlist_saves(')) {
    const [user_id, playlist_id] = vals;
    if (!db.playlist_saves.some((s) => s.user_id === user_id && s.playlist_id === Number(playlist_id))) {
      db.playlist_saves.push({ user_id, playlist_id: Number(playlist_id), created_at: new Date().toISOString() });
    }
    return [];
  }
  if (ql.startsWith('delete from playlist_saves where user_id=')) {
    const [uid, pid] = vals;
    db.playlist_saves = db.playlist_saves.filter((s) => !(s.user_id === uid && s.playlist_id === Number(pid)));
    return [];
  }

  // --- LIKES ---
  if (ql.startsWith('select * from likes where user_id=')) {
    const [uid] = vals;
    return db.likes.filter((l) => l.user_id === uid).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  if (ql.startsWith('select video_id as id, title, artist from likes where user_id=')) {
    const [uid] = vals;
    return db.likes
      .filter((l) => l.user_id === uid)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 40)
      .map((l) => ({ id: l.video_id, title: l.title, artist: l.artist }));
  }
  if (ql.startsWith('insert into likes(')) {
    const [user_id, video_id, title, artist, thumb, duration] = vals;
    if (!db.likes.some((l) => l.user_id === user_id && l.video_id === video_id)) {
      db.likes.push({ user_id, video_id, title, artist, thumb, duration, created_at: new Date().toISOString() });
    }
    return [];
  }
  if (ql.startsWith('delete from likes where user_id=')) {
    const [uid, vid] = vals;
    db.likes = db.likes.filter((l) => !(l.user_id === uid && l.video_id === vid));
    return [];
  }

  // --- QUEUE ---
  if (ql.startsWith('select items,idx,coalesce(pos,0) as pos from queue where user_id=')) {
    const [uid] = vals;
    return db.queue.filter((x) => x.user_id === uid);
  }
  if (ql.startsWith('insert into queue(')) {
    const [user_id, itemsJson, idx, pos] = vals;
    const items = typeof itemsJson === 'string' ? JSON.parse(itemsJson) : itemsJson;
    const ex = db.queue.find((x) => x.user_id === user_id);
    if (ex) {
      ex.items = items;
      ex.idx = idx;
      ex.pos = pos;
    } else {
      db.queue.push({ user_id, items, idx, pos });
    }
    return [];
  }
  if (ql.startsWith('update queue set pos=')) {
    const [pos, uid, idx] = vals;
    const ex = db.queue.find((x) => x.user_id === uid && x.idx === idx);
    if (ex) ex.pos = pos;
    return [];
  }

  // --- HISTORY & STATS ---
  if (ql.startsWith('insert into history(')) {
    const [user_id, video_id, title, artist, seconds] = vals;
    db.history.push({ id: db.seq.history++, user_id, video_id, title, artist, seconds, played_at: new Date().toISOString() });
    return [];
  }
  if (ql.startsWith('delete from history where user_id=')) {
    const [uid] = vals;
    db.history = db.history.filter((h) => h.user_id !== uid);
    return [];
  }
  if (ql.includes('from history where user_id=') && ql.includes('played_at > now()')) {
    const [uid] = vals;
    const cutoff = Date.now() - (ql.includes('60 days') ? 60 : 7) * 864e5;
    const rows = db.history.filter((h) => h.user_id === uid && new Date(h.played_at).getTime() >= cutoff);
    if (ql.startsWith('select distinct video_id')) {
      return [...new Set(rows.map((r) => r.video_id))].map((video_id) => ({ video_id }));
    }
    const byId = new Map<string, { id: string; title: string; artist: string; c: number; last: string }>();
    for (const r of rows) {
      const cur = byId.get(r.video_id);
      if (!cur) byId.set(r.video_id, { id: r.video_id, title: r.title, artist: r.artist, c: 1, last: r.played_at });
      else {
        cur.c++;
        if (r.played_at > cur.last) cur.last = r.played_at;
      }
    }
    return [...byId.values()].sort((a, b) => b.c - a.c || b.last.localeCompare(a.last)).slice(0, 30);
  }
  if (ql.includes('from history where user_id=') && ql.includes('group by video_id order by max(played_at) desc')) {
    const [uid] = vals;
    const byId = new Map<string, { id: string; title: string; artist: string; last: string }>();
    for (const r of db.history.filter((h) => h.user_id === uid)) {
      const cur = byId.get(r.video_id);
      if (!cur || r.played_at > cur.last) byId.set(r.video_id, { id: r.video_id, title: r.title, artist: r.artist, last: r.played_at });
    }
    return [...byId.values()].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 40);
  }
  if (ql.includes('sum(seconds)') && ql.includes('from history')) {
    const [uid, since] = vals;
    const rows = db.history.filter((h) => h.user_id === uid && h.played_at >= since);
    return [{ s: rows.reduce((a, r) => a + (Number(r.seconds) || 0), 0), plays: rows.length }];
  }
  if (ql.includes('from history') && ql.includes('group by video_id order by plays desc')) {
    const [uid, since] = vals;
    const m = new Map<string, { id: string; title: string; artist: string; plays: number }>();
    for (const r of db.history.filter((h) => h.user_id === uid && h.played_at >= since)) {
      const cur = m.get(r.video_id);
      if (cur) cur.plays++;
      else m.set(r.video_id, { id: r.video_id, title: r.title, artist: r.artist, plays: 1 });
    }
    return [...m.values()].sort((a, b) => b.plays - a.plays).slice(0, 5);
  }
  if (ql.includes('from history') && ql.includes('group by artist order by plays desc')) {
    const [uid, since] = vals;
    const m = new Map<string, number>();
    for (const r of db.history.filter((h) => h.user_id === uid && h.played_at >= since)) {
      if (r.artist) m.set(r.artist, (m.get(r.artist) || 0) + 1);
    }
    return [...m.entries()]
      .map(([artist, plays]) => ({ artist, plays }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5);
  }
  if (ql.includes('extract(hour from played_at)')) {
    const [uid, since] = vals;
    const m = new Map<number, number>();
    for (const r of db.history.filter((h) => h.user_id === uid && h.played_at >= since)) {
      const h = new Date(r.played_at).getHours();
      m.set(h, (m.get(h) || 0) + 1);
    }
    const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? [{ h: top[0], c: top[1] }] : [];
  }
  if (ql.includes('select distinct played_at::date')) {
    const [uid] = vals;
    const days = [...new Set(db.history.filter((h) => h.user_id === uid).map((h) => h.played_at.slice(0, 10)))];
    return days.sort((a, b) => b.localeCompare(a)).map((d) => ({ d }));
  }

  // --- ACTIVITY ---
  if (ql.includes('as unread from activity a')) {
    const [uid] = vals;
    const u = db.users.find((x) => x.id === uid);
    const seen = u?.activity_seen || '';
    const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
    const unread = db.activity.filter((a) => a.user_id === uid && a.created_at > seen && a.created_at > cutoff).length;
    return [{ unread }];
  }
  if (ql.startsWith('delete from activity where user_id=')) {
    const [uid] = vals;
    const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
    db.activity = db.activity.filter((a) => !(a.user_id === uid && a.created_at < cutoff));
    return [];
  }
  if (ql.includes('from activity a left join users u')) {
    const [uid1, uid2] = vals;
    const u = db.users.find((x) => x.id === uid1);
    const seen = u?.activity_seen || '';
    return db.activity
      .filter((a) => a.user_id === uid2)
      .sort((a, b) => b.id - a.id)
      .slice(0, 100)
      .map((a) => {
        const actor = db.users.find((x) => x.id === a.actor_id);
        return {
          id: a.id,
          kind: a.kind,
          playlist_id: a.playlist_id,
          playlist_name: a.playlist_name,
          created_at: a.created_at,
          actor: actor?.username || null,
          actor_name: actor?.display_name || null,
          actor_avatar: actor?.avatar || null,
          fresh: a.created_at > seen,
          playlist_exists: db.playlists.some((p) => p.id === a.playlist_id),
        };
      });
  }
  if (ql.startsWith('insert into activity(')) {
    const [user_id, actor_id, kind, playlist_id, playlist_name] = vals;
    db.activity.push({ id: db.seq.activity++, user_id, actor_id, kind, playlist_id, playlist_name, created_at: new Date().toISOString() });
    return [];
  }

  // --- LYRICS CACHE ---
  if (ql.startsWith('select data from lyrics_cache')) {
    const [key] = vals;
    const row = db.lyrics_cache.find((x) => x.key === key);
    return row ? [{ data: row.data }] : [];
  }
  if (ql.startsWith('insert into lyrics_cache(')) {
    const [key, dataJson, synced] = vals;
    const data = typeof dataJson === 'string' ? JSON.parse(dataJson) : dataJson;
    const ex = db.lyrics_cache.find((x) => x.key === key);
    if (ex) {
      ex.data = data;
      ex.synced = synced;
      ex.updated_at = new Date().toISOString();
    } else {
      db.lyrics_cache.push({ key, data, synced, updated_at: new Date().toISOString() });
    }
    return [];
  }

  // --- SONGS / EVENTS / GRAPH ---
  if (ql.startsWith('insert into songs(') && ql.includes('on conflict (video_id) do update')) {
    const [video_id, title, artist, thumb, duration, played, fin, sk] = vals;
    const ex = db.songs.find((s) => s.video_id === video_id);
    if (ex) {
      ex.title = title;
      if (artist) ex.artist = artist;
      if (thumb) ex.thumb = thumb;
      ex.duration = Math.max(ex.duration || 0, duration || 0);
      ex.plays += played;
      ex.finishes += fin;
      ex.skips += sk;
      ex.updated_at = new Date().toISOString();
    } else {
      db.songs.push({ video_id, title, artist, thumb, duration, plays: played, finishes: fin, skips: sk, updated_at: new Date().toISOString() });
    }
    return [];
  }
  if (ql.startsWith('insert into songs(') && ql.includes('on conflict do nothing')) {
    const [ids, titles, artists, thumbs, durations] = vals;
    (ids as string[]).forEach((video_id, i) => {
      if (!db.songs.some((s) => s.video_id === video_id)) {
        db.songs.push({ video_id, title: titles[i], artist: artists[i], thumb: thumbs[i], duration: durations[i], plays: 0, finishes: 0, skips: 0, updated_at: new Date().toISOString() });
      }
    });
    return [];
  }
  if (ql.startsWith('insert into events(')) {
    const [user_id, video_id, kind, seconds, prev_id, auto, query] = vals;
    db.events.push({ id: db.seq.events++, user_id, video_id, kind, seconds, prev_id, auto, query, created_at: new Date().toISOString() });
    return [];
  }
  if (ql.startsWith('insert into song_links(')) {
    const [a, b, d, _b, _a, d2] = vals;
    const upsert = (x: string, y: string, w: number) => {
      const ex = db.song_links.find((l) => l.a === x && l.b === y);
      if (ex) {
        ex.w = Math.min(50, Math.max(-5, ex.w + w));
        ex.updated_at = new Date().toISOString();
      } else {
        db.song_links.push({ a: x, b: y, w, updated_at: new Date().toISOString() });
      }
    };
    upsert(a, b, d);
    upsert(b, a, d2);
    return [];
  }
  if (ql.includes('from songs where video_id = any(')) {
    const [ids] = vals;
    const set = new Set(ids as string[]);
    return db.songs.filter((s) => set.has(s.video_id)).map((s) => ({ video_id: s.video_id, finishes: s.finishes, skips: s.skips }));
  }

  return [];
}

const hasDb = !!process.env.DATABASE_URL;
if (!hasDb && typeof console !== 'undefined') {
  console.warn('[AI Studio] DATABASE_URL not set — using in-memory database fallback');
}

const neonSql = hasDb ? (neon(process.env.DATABASE_URL as string) as any) : null;
let forceMock = !hasDb;

export const sql: (strings: TemplateStringsArray, ...values: any[]) => Promise<any[]> = async (
  strings: TemplateStringsArray,
  ...values: any[]
) => {
  if (forceMock || !neonSql) {
    return mockQuery(strings, ...values);
  }
  try {
    return await neonSql(strings, ...values);
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (!process.env.VERCEL && /fetch failed|connecting to database|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(msg)) {
      forceMock = true;
      console.warn('[AI Studio] Remote DB unreachable — switching to in-memory database fallback');
      return mockQuery(strings, ...values);
    }
    throw err;
  }
};
