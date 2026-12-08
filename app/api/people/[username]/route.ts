import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
/* a public profile: who they are, follower counts, and their PUBLIC playlists only */
export async function GET(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const uname = decodeURIComponent(String(params?.username || '')).trim().replace(/^@/, '').toLowerCase();
  if (!uname) return json({ error: 'Not found' }, 404);
  const u = (await sql`SELECT id,username,display_name,avatar,created_at FROM users WHERE lower(username)=${uname}`)[0];
  if (!u) return json({ error: 'Not found' }, 404);
  const [c] = await sql`SELECT (SELECT COUNT(*)::int FROM follows WHERE following_id=${u.id}) AS followers,
    (SELECT COUNT(*)::int FROM follows WHERE follower_id=${u.id}) AS following,
    EXISTS(SELECT 1 FROM follows WHERE follower_id=${uid} AND following_id=${u.id}) AS is_following`;
  const playlists = await sql`SELECT p.id,p.name,p.cover,p.slug,
    (SELECT thumb FROM playlist_tracks f WHERE f.playlist_id=p.id AND f.thumb<>'' ORDER BY f.id LIMIT 1) first_thumb,
    (SELECT COUNT(*)::int FROM playlist_tracks t WHERE t.playlist_id=p.id) count,
    (SELECT COUNT(*)::int FROM playlist_collabs k WHERE k.playlist_id=p.id) collabs
    FROM playlists p WHERE p.user_id=${u.id} AND p.is_public ORDER BY p.id DESC`;
  return json({ user: { id: u.id, username: u.username, display_name: u.display_name, avatar: u.avatar, joined: u.created_at }, me: u.id === uid, followers: 0, following: 0, is_following: false, ...(c || {}), playlists: playlists || [] });
}
