import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { esc } from '@/lib/access';
export const dynamic = 'force-dynamic';
/* search people by username or display name */
export async function GET(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const q = (new URL(req.url).searchParams.get('q') || '').trim().replace(/^@/, '').slice(0, 40).toLowerCase();
  if (!q) return json({ people: [] });
  const starts = esc(q) + '%', has = '%' + esc(q) + '%';
  const people = await sql`SELECT u.id,u.username,u.display_name,u.avatar,
    (SELECT COUNT(*)::int FROM follows WHERE following_id=u.id) AS followers,
    EXISTS(SELECT 1 FROM follows WHERE follower_id=${uid} AND following_id=u.id) AS following
    FROM users u WHERE u.id<>${uid} AND (lower(u.username) LIKE ${has} OR lower(COALESCE(u.display_name,'')) LIKE ${has})
    ORDER BY (lower(u.username)=${q}) DESC, (lower(u.username) LIKE ${starts}) DESC, u.username LIMIT 20`;
  return json({ people });
}
