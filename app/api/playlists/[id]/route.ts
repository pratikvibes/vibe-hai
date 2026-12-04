import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { access, newSlug } from '@/lib/access'; import { log } from '@/lib/activity';
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const a = await access(uid, params.id); if (!a) return json({ error: 'Not found' }, 404);
  const { pl, role } = a;
  let t: any[];
  try { t = await sql`SELECT id AS row, video_id AS id, title, artist, thumb, duration, added_at AS added FROM playlist_tracks WHERE playlist_id=${pl.id} ORDER BY pos NULLS LAST, id`; }
  catch { t = await sql`SELECT id AS row, video_id AS id, title, artist, thumb, duration, added_at AS added FROM playlist_tracks WHERE playlist_id=${pl.id} ORDER BY id`; }
  const collabs = await sql`SELECT u.id,u.username,u.display_name,u.avatar FROM playlist_collabs c JOIN users u ON u.id=c.user_id WHERE c.playlist_id=${pl.id} ORDER BY c.created_at`;
  return json({
    id: pl.id, name: pl.name, cover: pl.cover, is_public: pl.is_public, slug: pl.is_public ? pl.slug : null, role, saved: pl.saved,
    owner: { username: pl.username, display_name: pl.display_name, avatar: pl.avatar }, collabs, tracks: t,
  });
}
export async function PATCH(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const a = await access(uid, params.id); if (!a || a.role !== 'owner') return json({ error: 'Not found' }, 404);
  const b = await req.json(), id = a.pl.id;
  if (b.name !== undefined && String(b.name).trim()) await sql`UPDATE playlists SET name=${String(b.name).trim().slice(0, 60)} WHERE id=${id}`;
  if (b.cover !== undefined) await sql`UPDATE playlists SET cover=${b.cover} WHERE id=${id}`;
  if (b.is_public !== undefined) await sql`UPDATE playlists SET is_public=${!!b.is_public}, slug=COALESCE(slug,${newSlug()}) WHERE id=${id}`; // the link stays the same if it is switched off and on again
  return json({ ok: true });
}
export async function DELETE(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const a = await access(uid, params.id); if (!a || a.role !== 'owner') return json({ error: 'Not found' }, 404);
  await sql`DELETE FROM playlists WHERE id=${a.pl.id}`;
  await log(uid, 'playlist_deleted', null, null, a.pl.name);
  return json({ ok: true });
}
