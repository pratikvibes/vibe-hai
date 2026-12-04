import { sql } from './db';
import type { Track } from './music';
import { foldEvents, type EventRow, type Signals } from './rank';

/* Your own song graph, built from data the app already has plus the events it now records:
     song_links      songs played after each other (finished = stronger, skipped = weaker), updated live by /api/event
     playlist_tracks songs that share a playlist (including imported Spotify playlists)
     likes           songs liked by the same person
   Every query is optional: if one fails or is empty, the queue simply falls back to the YouTube sources. */

export type Seedw = { id: string; w: number };
export type GraphCand = Track & { g: number };

const list = (r: any): any[] => (Array.isArray(r) ? r : []);
const tr = (r: any): Track => ({ id: r.id, title: r.title || '', artist: r.artist || '', thumb: r.thumb || `https://i.ytimg.com/vi/${r.id}/mqdefault.jpg`, duration: Number(r.duration) || 0 });

/** Songs closest to the weighted seeds, from the three graph sources, each scaled to 0..1 and then blended. */
export async function graphCandidates(seeds: Seedw[], artist = '', skipId = ''): Promise<GraphCand[]> {
  if (!seeds.length) return [];
  const ids = seeds.map((s) => s.id), ws = seeds.map((s) => s.w);

  const links = sql`
    SELECT s.video_id AS id, s.title, s.artist, s.thumb, s.duration,
           SUM(l.w * k.w * EXP(-EXTRACT(EPOCH FROM (now() - l.updated_at)) / 86400.0 / 90.0))::float8 AS g
    FROM song_links l
    JOIN unnest(${ids}::text[], ${ws}::float8[]) AS k(id, w) ON l.a = k.id
    JOIN songs s ON s.video_id = l.b
    WHERE l.w > 0 AND l.b <> ALL(${ids}::text[])
    GROUP BY s.video_id, s.title, s.artist, s.thumb, s.duration
    ORDER BY g DESC LIMIT 60`;

  // songs that share a playlist with the seeds; long playlists count less (1/sqrt(size)), hits everywhere count less
  const lists = sql`
    WITH k AS (SELECT * FROM unnest(${ids}::text[], ${ws}::float8[]) AS k(id, w)),
    pl AS (SELECT pt.playlist_id, SUM(k.w) AS sw FROM playlist_tracks pt JOIN k ON k.id = pt.video_id GROUP BY pt.playlist_id),
    sz AS (SELECT pt.playlist_id, COUNT(*)::float8 AS n FROM playlist_tracks pt JOIN pl ON pl.playlist_id = pt.playlist_id GROUP BY pt.playlist_id),
    cand AS (
      SELECT p.video_id, MAX(p.title) AS title, MAX(p.artist) AS artist, MAX(p.thumb) AS thumb, MAX(p.duration) AS duration,
             SUM(pl.sw / SQRT(sz.n)) AS sc
      FROM playlist_tracks p JOIN pl ON pl.playlist_id = p.playlist_id JOIN sz ON sz.playlist_id = p.playlist_id
      WHERE p.video_id <> ALL(${ids}::text[]) GROUP BY p.video_id)
    SELECT c.video_id AS id, c.title, c.artist, c.thumb, c.duration,
           (c.sc / SQRT(1 + (SELECT COUNT(*) FROM playlist_tracks x WHERE x.video_id = c.video_id)))::float8 AS g
    FROM cand c ORDER BY g DESC LIMIT 60`;

  // songs liked by people who liked the seeds
  const likes = sql`
    WITH k AS (SELECT * FROM unnest(${ids}::text[], ${ws}::float8[]) AS k(id, w)),
    u AS (SELECT l.user_id, SUM(k.w) AS sw FROM likes l JOIN k ON k.id = l.video_id GROUP BY l.user_id),
    sz AS (SELECT l.user_id, COUNT(*)::float8 AS n FROM likes l JOIN u ON u.user_id = l.user_id GROUP BY l.user_id)
    SELECT l.video_id AS id, MAX(l.title) AS title, MAX(l.artist) AS artist, MAX(l.thumb) AS thumb, MAX(l.duration) AS duration,
           SUM(u.sw / SQRT(sz.n))::float8 AS g
    FROM likes l JOIN u ON u.user_id = l.user_id JOIN sz ON sz.user_id = l.user_id
    WHERE l.video_id <> ALL(${ids}::text[]) GROUP BY l.video_id ORDER BY g DESC LIMIT 60`;

  // other songs we already know by the same channel/artist, best finish rate first
  const same = artist
    ? sql`SELECT video_id AS id, title, artist, thumb, duration FROM songs
          WHERE lower(artist) = lower(${artist}) AND video_id <> ${skipId}
          ORDER BY (finishes + 1.0) / (finishes + skips + 2.0) DESC, plays DESC LIMIT 25`
    : Promise.resolve([]);

  const [a, b, c, d] = await Promise.all([links, lists, likes, same].map((p) => Promise.resolve(p).then(list).catch(() => [] as any[])));
  const out = new Map<string, GraphCand>();
  const add = (rows: any[], weight: number, flat = false) => {
    const max = rows.reduce((m, r) => Math.max(m, Number(r.g) || 0), 0);
    rows.forEach((r, i) => {
      if (!r?.id) return;
      const v = weight * (flat ? 1 / (1 + i / 8) : max > 0 ? (Number(r.g) || 0) / max : 0);
      const o = out.get(r.id);
      if (o) o.g += v; else out.set(r.id, { ...tr(r), g: v });
    });
  };
  add(a, 1); add(b, 0.8); add(c, 0.5); add(d, 0.3, true);
  return [...out.values()].sort((x, y) => y.g - x.g).slice(0, 90);
}

/** What this person's recent behaviour says: artist affinity, skipped songs, and what they heard this week. */
export async function signalsOf(uid: number, skips: { id: string; title?: string; artist?: string }[] = []): Promise<Signals> {
  let rows: EventRow[] = [];
  let heard = new Set<string>();
  try {
    const [ev, hs] = await Promise.all([
      sql`SELECT e.video_id, s.title, s.artist, e.kind, e.auto, EXTRACT(EPOCH FROM (now() - e.created_at)) / 86400.0 AS age
          FROM events e LEFT JOIN songs s ON s.video_id = e.video_id
          WHERE e.user_id = ${uid} AND e.created_at > now() - interval '60 days' AND e.kind IN ('finish','skip','part','like','search')
          ORDER BY e.created_at DESC LIMIT 600`,
      sql`SELECT DISTINCT video_id FROM history WHERE user_id = ${uid} AND played_at > now() - interval '7 days'`,
    ]);
    rows = list(ev).map((r) => ({ ...r, age: Number(r.age) || 0 }));
    heard = new Set(list(hs).map((r) => r.video_id));
  } catch {}
  // skips from this very session may not have reached the database yet
  skips.forEach((s) => rows.push({ video_id: s.id, title: s.title, artist: s.artist, kind: 'skip', auto: true, age: 0 }));
  return { ...foldEvents(rows), heard };
}

/** How all users treat these songs when the queue plays them: finishes vs skips. */
export async function crowdOf(ids: string[]): Promise<Map<string, { f: number; s: number }>> {
  const m = new Map<string, { f: number; s: number }>();
  if (!ids.length) return m;
  try {
    list(await sql`SELECT video_id, finishes, skips FROM songs WHERE video_id = ANY(${ids}::text[])`)
      .forEach((r) => m.set(r.video_id, { f: Number(r.finishes) || 0, s: Number(r.skips) || 0 }));
  } catch {}
  return m;
}

/** Remember songs the queue found, so the graph's own song pool grows with use. */
export async function saveSongs(tracks: Track[]): Promise<void> {
  const t = tracks.filter((x) => x.id && x.title).slice(0, 80);
  if (!t.length) return;
  try {
    await sql`INSERT INTO songs(video_id, title, artist, thumb, duration)
              SELECT * FROM unnest(${t.map((x) => x.id)}::text[], ${t.map((x) => x.title)}::text[], ${t.map((x) => x.artist || '')}::text[], ${t.map((x) => x.thumb || '')}::text[], ${t.map((x) => Math.round(x.duration || 0))}::int[])
              ON CONFLICT (video_id) DO NOTHING`;
  } catch {}
}
