import { recommend } from '@/lib/autoplay'; import { getUserId, json, unauth } from '@/lib/auth';
import { sql } from '@/lib/db'; import { buildTaste, type Taste } from '@/lib/taste';
import { graphCandidates, signalsOf, crowdOf, saveSongs, type Seedw } from '@/lib/graph';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';

/** What this person likes: their likes, most played songs (60 days) and latest plays. Empty for a new account. */
async function tasteOf(uid: number): Promise<{ taste: Taste; heard: string[] }> {
  try {
    const [likes, top, last] = await Promise.all([
      sql`SELECT video_id AS id, title, artist FROM likes WHERE user_id=${uid} ORDER BY created_at DESC LIMIT 40`,
      sql`SELECT video_id AS id, MAX(title) AS title, MAX(artist) AS artist, COUNT(*)::int AS c FROM history
          WHERE user_id=${uid} AND played_at > now() - interval '60 days' GROUP BY video_id ORDER BY c DESC, MAX(played_at) DESC LIMIT 30`,
      sql`SELECT video_id AS id, MAX(title) AS title, MAX(artist) AS artist FROM history WHERE user_id=${uid}
          GROUP BY video_id ORDER BY MAX(played_at) DESC LIMIT 40`,
    ]);
    return { taste: buildTaste(likes as any, top as any, last as any), heard: (last as any[]).slice(0, 25).map((r) => r.id) };
  } catch { return { taste: [], heard: [] }; }
}

export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { seed, recent = [], exclude = [], intent = null, skips = [] } = await req.json();
  if (!seed?.id || !seed?.title) return json({ tracks: [] });
  try {
    const { taste, heard } = await tasteOf(uid);
    // songs you just heard in earlier sessions are not suggested again right away
    const skip = [...new Set([...exclude.slice(-400), ...heard])];
    const rec = recent.slice(-12);
    const left = intent && typeof intent.left === 'number' ? Math.max(0, Math.min(1, intent.left)) : 0;

    // graph seeds: the song playing, the last few songs (older = less), the search that started the session, your top taste songs
    const w = new Map<string, number>(); const put = (id: string | undefined, x: number) => { if (id && x > 0) w.set(id, Math.max(w.get(id) || 0, x)); };
    put(seed.id, 1);
    rec.filter((r: any) => r?.id && r.id !== seed.id).reverse().slice(0, 3).forEach((r: any, i: number) => put(r.id, [0.6, 0.4, 0.25][i]));
    if (intent?.id && left >= 0.2) put(intent.id, 1.2 * left);
    const top = taste[0]?.w || 1; taste.slice(0, 4).forEach((t) => put(t.id, 0.25 * (t.w / top)));
    const seeds: Seedw[] = [...w].map(([id, x]) => ({ id, w: x }));

    const [graph, signals] = await Promise.all([
      graphCandidates(seeds, seed.artist || '', seed.id).catch(() => []),
      signalsOf(uid, Array.isArray(skips) ? skips.slice(-12) : []).catch(() => undefined),
    ]);
    const tracks = await recommend({ seed, recent: rec, exclude: skip, taste, graph, signals, intent: intent?.id ? { ...intent, left } : null, crowd: crowdOf });
    await saveSongs(tracks);
    return json({ tracks });
  } catch { return json({ tracks: [] }); }
}
