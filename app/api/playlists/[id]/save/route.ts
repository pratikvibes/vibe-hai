import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { access } from '@/lib/access';
export const dynamic = 'force-dynamic';
export async function POST(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const a = await access(uid, params.id); if (!a || a.role !== 'viewer') return json({ error: 'Not found' }, 404);
  await sql`INSERT INTO playlist_saves(user_id,playlist_id) VALUES(${uid},${a.pl.id}) ON CONFLICT DO NOTHING`;
  return json({ ok: true });
}
export async function DELETE(_: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  await sql`DELETE FROM playlist_saves WHERE user_id=${uid} AND playlist_id=${Number(params.id)}`;
  return json({ ok: true });
}
