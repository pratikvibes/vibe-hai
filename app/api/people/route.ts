import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { esc } from '@/lib/access';
export const dynamic = 'force-dynamic';
/* search people by username or display name (supports @handle prefix and bare @ to list accounts) */
export async function GET(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const raw = (new URL(req.url).searchParams.get('q') || '').trim();
  const isHandle = raw.startsWith('@');
  const q = raw.replace(/^@/, '').slice(0, 40).toLowerCase();
  if (!q && !isHandle) return json({ people: [] });
  if (!q && isHandle) {
    const people = await sql`SELECT u.id,u.username,u.display_name,u.avatar,u.created_at AS joined,
      (u.id=${uid}) AS me,
      (SELECT COUNT(*)::int FROM follows WHERE following_id=u.id) AS followers,
      EXISTS(SELECT 1 FROM follows WHERE follower_id=${uid} AND following_id=u.id) AS following
      FROM users u
      ORDER BY (u.id=${uid}) ASC, u.id DESC LIMIT 20`;
    return json({ people });
  }
  const starts = esc(q) + '%', has = '%' + esc(q) + '%';
  const people = await sql`SELECT u.id,u.username,u.display_name,u.avatar,u.created_at AS joined,
    (u.id=${uid}) AS me,
    (SELECT COUNT(*)::int FROM follows WHERE following_id=u.id) AS followers,
    EXISTS(SELECT 1 FROM follows WHERE follower_id=${uid} AND following_id=u.id) AS following
    FROM users u WHERE (lower(u.username) LIKE ${has} OR lower(COALESCE(u.display_name,'')) LIKE ${has})
    ORDER BY (u.id=${uid}) ASC, (lower(u.username)=${q}) DESC, (lower(u.username) LIKE ${starts}) DESC, u.username LIMIT 20`;
  return json({ people });
}
