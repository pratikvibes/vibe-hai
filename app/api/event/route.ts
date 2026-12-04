import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';

/* Listening events from the player: finish, skip, part (left after 30 s), search (played from search), like.
   They feed the automatic queue: song stats, a live song graph (which song follows which), and taste signals.
   Weights: a finished song strengthens the link from the song before it; a skip inside 30 s weakens it.
   Songs the queue picked count full; songs you picked yourself count less for skips. */
const KINDS = new Set(['finish', 'skip', 'part', 'search', 'like']);
const clip = (s: any, n: number) => String(s ?? '').slice(0, n);

export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  try {
    const b = await req.json();
    const kind = String(b.kind || ''), id = clip(b.id, 20), prev = clip(b.prev, 20), auto = !!b.auto;
    const title = clip(b.title, 300), artist = clip(b.artist, 200), thumb = clip(b.thumb, 400);
    const duration = Math.max(0, Math.min(36000, Math.round(Number(b.duration)) || 0)), seconds = Math.max(0, Math.min(36000, Math.round(Number(b.seconds)) || 0));
    if (!KINDS.has(kind) || !id || !title) return json({ ok: false });

    const played = kind === 'finish' || kind === 'skip' || kind === 'part';
    const fin = kind === 'finish' ? 1 : 0, sk = kind === 'skip' && auto ? 1 : 0; // crowd stats only blame songs the queue chose
    await sql`INSERT INTO songs(video_id,title,artist,thumb,duration,plays,finishes,skips) VALUES(${id},${title},${artist},${thumb},${duration},${played ? 1 : 0},${fin},${sk})
              ON CONFLICT (video_id) DO UPDATE SET title=EXCLUDED.title, artist=COALESCE(NULLIF(EXCLUDED.artist,''),songs.artist), thumb=COALESCE(NULLIF(EXCLUDED.thumb,''),songs.thumb),
                duration=GREATEST(songs.duration,EXCLUDED.duration), plays=songs.plays+EXCLUDED.plays, finishes=songs.finishes+EXCLUDED.finishes, skips=songs.skips+EXCLUDED.skips, updated_at=now()`;
    await sql`INSERT INTO events(user_id,video_id,kind,seconds,prev_id,auto,query) VALUES(${uid},${id},${kind},${seconds},${prev || null},${auto},${clip(b.query, 120) || null})`;

    // live graph: song `prev` was followed by song `id`
    if (played && prev && prev !== id) {
      const d = kind === 'finish' ? (auto ? 0.5 : 1.5) : kind === 'part' ? 0.3 : (auto ? -0.6 : -0.2);
      await sql`INSERT INTO song_links(a,b,w) VALUES(${prev},${id},${d}),(${id},${prev},${d * 0.5})
                ON CONFLICT (a,b) DO UPDATE SET w=LEAST(50,GREATEST(-5,song_links.w+EXCLUDED.w)), updated_at=now()`;
    }
    return json({ ok: true });
  } catch { return json({ ok: false }); }
}
