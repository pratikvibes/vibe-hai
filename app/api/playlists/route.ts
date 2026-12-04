import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { log } from '@/lib/activity';
export const dynamic = 'force-dynamic';
export async function GET() {
  const uid = await getUserId(); if (!uid) return unauth();
  // your own playlists, ones you collaborate on, and public ones you saved
  return json({ playlists: await sql`SELECT p.id,p.name,p.cover,p.is_public,p.slug,u.username AS owner,
    CASE WHEN p.user_id=${uid} THEN 'owner' WHEN EXISTS(SELECT 1 FROM playlist_collabs c WHERE c.playlist_id=p.id AND c.user_id=${uid}) THEN 'collab' ELSE 'saved' END AS role,
    (SELECT thumb FROM playlist_tracks f WHERE f.playlist_id=p.id AND f.thumb<>'' ORDER BY f.id LIMIT 1) first_thumb,
    (SELECT COUNT(*)::int FROM playlist_tracks t WHERE t.playlist_id=p.id) count,
    (SELECT COALESCE(SUM(duration),0)::int FROM playlist_tracks d WHERE d.playlist_id=p.id) secs
    FROM playlists p JOIN users u ON u.id=p.user_id
    WHERE p.user_id=${uid}
      OR EXISTS(SELECT 1 FROM playlist_collabs c WHERE c.playlist_id=p.id AND c.user_id=${uid})
      OR (p.is_public AND EXISTS(SELECT 1 FROM playlist_saves s WHERE s.playlist_id=p.id AND s.user_id=${uid}))
    ORDER BY p.id DESC` });
}
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { name, cover = null } = await req.json();
  if (!name?.trim()) return json({ error: 'Give the playlist a name' }, 400);
  const r = await sql`INSERT INTO playlists(user_id,name,cover) VALUES(${uid},${name.trim().slice(0, 60)},${cover}) RETURNING id`;
  await log(uid, 'playlist_created', null, r[0].id, name.trim().slice(0, 60));
  return json({ id: r[0].id });
}
