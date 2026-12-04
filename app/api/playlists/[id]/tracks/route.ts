import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth'; import { MAX_LIST } from '@/lib/types'; import { access, canEdit } from '@/lib/access';
/* the owner and collaborators may add / remove songs */
async function owns(uid: number, id: string) { const a = await access(uid, id); return !!a && canEdit(a.role); }
export async function POST(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  if (!(await owns(uid, params.id))) return json({ error: 'Not found' }, 404);
  const t = await req.json();
  if (!t?.id || !t?.title) return json({ error: 'Missing song' }, 400);
  // the count check and the insert are one statement, so the 500 limit cannot be beaten by a race
  const r = await sql`INSERT INTO playlist_tracks(playlist_id,video_id,title,artist,thumb,duration)
    SELECT ${Number(params.id)}::int, ${String(t.id)}::text, ${String(t.title)}::text, ${String(t.artist || '')}::text, ${String(t.thumb || '')}::text, ${Number(t.duration) || 0}::int
    WHERE (SELECT COUNT(*) FROM playlist_tracks WHERE playlist_id=${Number(params.id)}::int) < ${MAX_LIST}::int
    RETURNING id`;
  if (!r.length) return json({ error: `This playlist is full (${MAX_LIST} songs max)` }, 409);
  return json({ ok: true });
}
export async function DELETE(req: Request, { params }: any) {
  const uid = await getUserId(); if (!uid) return unauth();
  if (!(await owns(uid, params.id))) return json({ error: 'Not found' }, 404);
  await sql`DELETE FROM playlist_tracks WHERE id=${new URL(req.url).searchParams.get('row')} AND playlist_id=${params.id}`;
  return json({ ok: true });
}
