import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
/* GET: the last 30 days (?count=1 = only the unread number). POST: mark everything as seen. */
export async function GET(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const [{ unread }] = await sql`SELECT COUNT(*)::int AS unread FROM activity a JOIN users u ON u.id=a.user_id WHERE a.user_id=${uid} AND a.created_at>u.activity_seen AND a.created_at>now()-interval '30 days'`;
  if (new URL(req.url).searchParams.get('count')) return json({ unread });
  await sql`DELETE FROM activity WHERE user_id=${uid} AND created_at<now()-interval '30 days'`;
  const items = await sql`SELECT a.id,a.kind,a.playlist_id,a.playlist_name,a.created_at,u.username AS actor,u.display_name AS actor_name,u.avatar AS actor_avatar,
    (a.created_at>(SELECT activity_seen FROM users WHERE id=${uid})) AS fresh,
    EXISTS(SELECT 1 FROM playlists p WHERE p.id=a.playlist_id) AS playlist_exists
    FROM activity a LEFT JOIN users u ON u.id=a.actor_id WHERE a.user_id=${uid} ORDER BY a.id DESC LIMIT 100`;
  return json({ items, unread });
}
export async function POST() {
  const uid = await getUserId(); if (!uid) return unauth();
  await sql`UPDATE users SET activity_seen=now() WHERE id=${uid}`;
  return json({ ok: true });
}
