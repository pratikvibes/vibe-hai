import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
const target = async (name: string) => (await sql`SELECT id FROM users WHERE lower(username)=${name.toLowerCase()}`)[0]?.id as number | undefined;
export async function POST(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const t = await target(params.username); if (!t) return json({ error: 'Not found' }, 404);
  if (t === uid) return json({ error: 'You cannot follow yourself' }, 400);
  await sql`INSERT INTO follows(follower_id,following_id) VALUES(${uid},${t}) ON CONFLICT DO NOTHING`;
  return json({ ok: true });
}
export async function DELETE(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const t = await target(params.username); if (!t) return json({ error: 'Not found' }, 404);
  await sql`DELETE FROM follows WHERE follower_id=${uid} AND following_id=${t}`;
  return json({ ok: true });
}
