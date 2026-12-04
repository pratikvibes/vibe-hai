export const maxDuration = 25;
import { getLyrics } from '@/lib/music'; import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export async function GET(req: Request) {
  if (!(await getUserId())) return unauth();
  const p = new URL(req.url).searchParams;
  const title = p.get('title') || '', artist = p.get('artist') || '', duration = +(p.get('duration') || 0);
  const id = /^[\w-]{11}$/.test(p.get('id') || '') ? (p.get('id') as string) : '';
  const key = `v2|${title}|${artist}|${Math.round(duration)}|${id}`.toLowerCase().slice(0, 400); // v2: results from the deep sync (older cached rows are ignored)
  try { // shared cache: a song looked up once is instant for everyone afterwards
    const r = await sql`SELECT data FROM lyrics_cache WHERE key=${key} AND updated_at > now() - (CASE WHEN synced THEN interval '30 days' ELSE interval '1 day' END)`;
    if (r.length) return json(r[0].data);
  } catch {}
  try {
    const d = await getLyrics(title, artist, duration, id);
    if (d.lines || d.plain) { try { await sql`INSERT INTO lyrics_cache(key,data,synced) VALUES(${key},${JSON.stringify(d)}::jsonb,${!!d.lines && d.sync !== 'estimated'}) ON CONFLICT (key) DO UPDATE SET data=EXCLUDED.data, synced=EXCLUDED.synced, updated_at=now()`; } catch {} }
    return json(d);
  } catch { return json({ lines: null, plain: null }); }
}
