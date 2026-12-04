import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
/* ?kind=followers | following */
export async function GET(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const t = (await sql`SELECT id FROM users WHERE lower(username)=${String(params.username).toLowerCase()}`)[0]?.id;
  if (!t) return json({ error: 'Not found' }, 404);
  const followers = new URL(req.url).searchParams.get('kind') !== 'following';
  const people = followers
    ? await sql`SELECT u.id,u.username,u.display_name,u.avatar,(u.id=${uid}) AS me,EXISTS(SELECT 1 FROM follows x WHERE x.follower_id=${uid} AND x.following_id=u.id) AS following
        FROM follows f JOIN users u ON u.id=f.follower_id WHERE f.following_id=${t} ORDER BY f.created_at DESC LIMIT 200`
    : await sql`SELECT u.id,u.username,u.display_name,u.avatar,(u.id=${uid}) AS me,EXISTS(SELECT 1 FROM follows x WHERE x.follower_id=${uid} AND x.following_id=u.id) AS following
        FROM follows f JOIN users u ON u.id=f.following_id WHERE f.follower_id=${t} ORDER BY f.created_at DESC LIMIT 200`;
  return json({ people });
}
