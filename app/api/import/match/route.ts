import { sql } from '@/lib/db'; import { searchYT } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth'; import { MAX_LIST } from '@/lib/types';
export const maxDuration = 30;
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { playlistId, tracks = [] } = await req.json();
  const pid = Number(playlistId);
  if (!(await sql`SELECT 1 FROM playlists WHERE id=${pid} AND user_id=${uid}`).length) return json({ error: 'Not found' }, 404);
  const batch = tracks.slice(0, 5);
  // search in parallel, insert one by one so the 500 song limit is exact
  const found = await Promise.all(batch.map(async (t: any) => { try { return (await searchYT(`${t.artist ? t.artist + ' - ' : ''}${t.title}`, 1))[0] || null; } catch { return null; } }));
  const missed: string[] = []; let added = 0, full = false;
  for (let i = 0; i < batch.length; i++) {
    const t = batch[i], m = found[i];
    if (!m) { missed.push(`${t.artist ? t.artist + ' - ' : ''}${t.title}`); continue; }
    const r = await sql`INSERT INTO playlist_tracks(playlist_id,video_id,title,artist,thumb,duration)
      SELECT ${pid}::int, ${m.id}::text, ${m.title}::text, ${m.artist}::text, ${m.thumb}::text, ${m.duration}::int
      WHERE (SELECT COUNT(*) FROM playlist_tracks WHERE playlist_id=${pid}::int) < ${MAX_LIST}::int RETURNING id`;
    if (r.length) added++; else { full = true; missed.push(`${t.artist ? t.artist + ' - ' : ''}${t.title} (playlist is full)`); }
  }
  return json({ added, missed, full });
}
