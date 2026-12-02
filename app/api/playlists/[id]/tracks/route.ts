import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
async function owns(uid: number, id: string) { return (await sql`SELECT 1 FROM playlists WHERE id=${id} AND user_id=${uid}`).length > 0; }
export async function POST(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  if (!(await owns(uid, params.id))) return json({ error: 'Not found' }, 404);
  const t = await req.json();
  await sql`INSERT INTO playlist_tracks(playlist_id,video_id,title,artist,thumb,duration) VALUES(${params.id},${t.id},${t.title},${t.artist},${t.thumb},${t.duration || 0})`;
  return json({ ok: true });
}
export async function DELETE(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  if (!(await owns(uid, params.id))) return json({ error: 'Not found' }, 404);
  await sql`DELETE FROM playlist_tracks WHERE id=${new URL(req.url).searchParams.get('row')} AND playlist_id=${params.id}`;
  return json({ ok: true });
}
