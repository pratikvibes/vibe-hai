import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { access } from '@/lib/access'; import { log } from '@/lib/activity';
export const dynamic = 'force-dynamic';
export async function POST(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const a = await access(uid, params.id); if (!a || a.role !== 'owner') return json({ error: 'Only the owner can invite people' }, 403);
  const name = String((await req.json()).username || '').trim().replace(/^@/, '').toLowerCase();
  const u = (await sql`SELECT id,username,display_name,avatar FROM users WHERE lower(username)=${name}`)[0];
  if (!u) return json({ error: 'No user with that username' }, 404);
  if (u.id === uid) return json({ error: 'You already own this playlist' }, 400);
  const ins = await sql`INSERT INTO playlist_collabs(playlist_id,user_id) VALUES(${a.pl.id},${u.id}) ON CONFLICT DO NOTHING RETURNING 1`;
  if (ins.length) { await log(uid, 'collab_joined', u.id, a.pl.id, a.pl.name); await log(u.id, 'collab_added_you', uid, a.pl.id, a.pl.name); }
  return json({ user: u });
}
export async function DELETE(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  const a = await access(uid, params.id); if (!a) return json({ error: 'Not found' }, 404);
  const who = Number(new URL(req.url).searchParams.get('user'));
  if (a.role !== 'owner' && who !== uid) return json({ error: 'Not allowed' }, 403); // a collaborator can only leave
  await sql`DELETE FROM playlist_collabs WHERE playlist_id=${a.pl.id} AND user_id=${who}`;
  return json({ ok: true });
}
