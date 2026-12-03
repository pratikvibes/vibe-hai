import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
import { mixYT } from '@/lib/music'; import { recommend } from '@/lib/autoplay'; import { buildTaste, pickSeeds } from '@/lib/taste';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const day = () => new Date().toISOString().slice(0, 10);
// one "daily mix" per person per day, kept in memory so reloading the home page does not search again
const mixes = new Map<string, any[]>();

/** Home page extras: recently played, "because you liked X" and a daily mix built from your taste. Each part fails on its own. */
export async function GET() {
  const uid = await getUserId(); if (!uid) return unauth();
  let likes: any[] = [], top: any[] = [], recent: any[] = [];
  try {
    [likes, top, recent] = await Promise.all([
      sql`SELECT video_id AS id, title, artist FROM likes WHERE user_id=${uid} ORDER BY created_at DESC LIMIT 40`,
      sql`SELECT video_id AS id, MAX(title) AS title, MAX(artist) AS artist, COUNT(*)::int AS c FROM history
          WHERE user_id=${uid} AND played_at > now() - interval '60 days' GROUP BY video_id ORDER BY c DESC, MAX(played_at) DESC LIMIT 30`,
      sql`SELECT video_id AS id, MAX(title) AS title, MAX(artist) AS artist FROM history WHERE user_id=${uid}
          GROUP BY video_id ORDER BY MAX(played_at) DESC LIMIT 14`,
    ]) as any;
  } catch { return json({ recent: [], because: null, daily: [] }); }

  const recentTracks = recent.map((r) => ({ id: r.id, title: r.title, artist: r.artist || '', thumb: thumb(r.id), duration: 0 }));
  const heard = new Set<string>([...recent.map((r) => r.id)]);

  // because you liked X: a random one of your 5 newest likes, then YouTube's own radio for it
  const becauseP = (async () => {
    const pool = likes.slice(0, 5); if (!pool.length) return null;
    const seed = pool[Math.floor(Math.random() * pool.length)];
    const tracks = (await mixYT(seed.id, 14)).filter((t) => !heard.has(t.id) && t.id !== seed.id).slice(0, 12);
    return tracks.length ? { seed: { id: seed.id, title: seed.title, artist: seed.artist || '' }, tracks } : null;
  })().catch(() => null);

  const dailyP = (async () => {
    const key = uid + ':' + day();
    const hit = mixes.get(key); if (hit) return hit;
    const taste = buildTaste(likes as any, top as any, recent as any); if (!taste.length) return [];
    const seed = pickSeeds(taste, 1, new Set(), new Set())[0] || taste[0];
    const tracks = await recommend({ seed: { id: seed.id, title: seed.title, artist: seed.artist, thumb: thumb(seed.id), duration: 0 }, exclude: [...heard], taste, limit: 20 });
    if (mixes.size > 500) mixes.clear();
    if (tracks.length) mixes.set(key, tracks);
    return tracks;
  })().catch(() => []);

  const [because, daily] = await Promise.all([becauseP, dailyP]);
  return json({ recent: recentTracks, because, daily });
}
