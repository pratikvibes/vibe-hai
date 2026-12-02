import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET() {
  const uid = await getUserId(); if (!uid) return unauth();
  return json({ playlists: await sql`SELECT p.id,p.name,p.cover,(SELECT thumb FROM playlist_tracks f WHERE f.playlist_id=p.id ORDER BY f.id LIMIT 1) first_thumb,(SELECT COUNT(*)::int FROM playlist_tracks t WHERE t.playlist_id=p.id) count,(SELECT COALESCE(SUM(duration),0)::int FROM playlist_tracks d WHERE d.playlist_id=p.id) secs FROM playlists p WHERE user_id=${uid} ORDER BY p.id DESC` });
}
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { name, cover = null } = await req.json();
  if (!name?.trim()) return json({ error: 'Give the playlist a name' }, 400);
  const r = await sql`INSERT INTO playlists(user_id,name,cover) VALUES(${uid},${name.trim().slice(0, 60)},${cover}) RETURNING id`;
  return json({ id: r[0].id });
}
