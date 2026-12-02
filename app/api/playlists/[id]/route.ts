import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const p = await sql`SELECT id,name,cover FROM playlists WHERE id=${params.id} AND user_id=${uid}`;
  if (!p.length) return json({ error: 'Not found' }, 404);
  const t = await sql`SELECT id AS row, video_id AS id, title, artist, thumb, duration, added_at AS added FROM playlist_tracks WHERE playlist_id=${params.id} ORDER BY id`;
  return json({ ...p[0], tracks: t });
}
export async function PATCH(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const b = await req.json();
  if (b.name !== undefined && String(b.name).trim()) await sql`UPDATE playlists SET name=${String(b.name).trim().slice(0, 60)} WHERE id=${params.id} AND user_id=${uid}`;
  if (b.cover !== undefined) await sql`UPDATE playlists SET cover=${b.cover} WHERE id=${params.id} AND user_id=${uid}`;
  return json({ ok: true });
}
export async function DELETE(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  await sql`DELETE FROM playlists WHERE id=${params.id} AND user_id=${uid}`;
  return json({ ok: true });
}
