import { recommend } from '@/lib/autoplay'; import { getUserId, json, unauth } from '@/lib/auth';
import { sql } from '@/lib/db'; import { buildTaste, type Taste } from '@/lib/taste';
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
  const { seed, recent = [], exclude = [] } = await req.json();
  if (!seed?.id || !seed?.title) return json({ tracks: [] });
  try {
    const { taste, heard } = await tasteOf(uid);
    // songs you just heard in earlier sessions are not suggested again right away
    const skip = [...new Set([...exclude.slice(-400), ...heard])];
    const tracks = await recommend({ seed, recent: recent.slice(-12), exclude: skip, taste });
    return json({ tracks });
  } catch { return json({ tracks: [] }); }
}
