import { sql } from '@/lib/db'; import { searchYT } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth';
export const maxDuration = 30;
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { playlistId, tracks = [] } = await req.json();
  if (!(await sql`SELECT 1 FROM playlists WHERE id=${playlistId} AND user_id=${uid}`).length) return json({ error: 'Not found' }, 404);
  const missed: string[] = []; let added = 0;
  await Promise.all(tracks.slice(0, 5).map(async (t: any) => {
    try {
      const [m] = await searchYT(`${t.artist} - ${t.title}`, 1);
      if (!m) throw 0;
      await sql`INSERT INTO playlist_tracks(playlist_id,video_id,title,artist,thumb,duration) VALUES(${playlistId},${m.id},${m.title},${m.artist},${m.thumb},${m.duration})`;
      added++;
    } catch { missed.push(`${t.artist} - ${t.title}`); }
  }));
  return json({ added, missed });
}
