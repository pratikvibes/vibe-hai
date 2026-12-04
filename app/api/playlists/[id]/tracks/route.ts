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
export async function PATCH(req: Request, { params }: any) {
  // save a new song order: body { order: [row id, row id, ...] } (first = top of the playlist)
  const uid = await getUserId(); if (!uid) return unauth();
  if (!(await owns(uid, params.id))) return json({ error: 'Not found' }, 404);
  const b = await req.json().catch(() => null);
  const ids: number[] = Array.isArray(b?.order) ? b.order.map(Number) : [];
  if (!ids.length || ids.length > MAX_LIST || ids.some((n) => !Number.isInteger(n)) || new Set(ids).size !== ids.length) return json({ error: 'Bad order' }, 400);
  await sql`UPDATE playlist_tracks t SET pos=v.p FROM unnest(${ids}::int[]) WITH ORDINALITY AS v(id,p) WHERE t.id=v.id AND t.playlist_id=${Number(params.id)}::int`;
  return json({ ok: true });
}
