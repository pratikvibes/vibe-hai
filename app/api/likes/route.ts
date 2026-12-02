import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
const map = (r: any) => ({ id: r.video_id, title: r.title, artist: r.artist, thumb: r.thumb, duration: r.duration, added: r.created_at });
export async function GET() {
  const uid = await getUserId(); if (!uid) return unauth();
  return json({ tracks: (await sql`SELECT * FROM likes WHERE user_id=${uid} ORDER BY created_at DESC`).map(map) });
}
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const t = await req.json();
  await sql`INSERT INTO likes(user_id,video_id,title,artist,thumb,duration) VALUES(${uid},${t.id},${t.title},${t.artist},${t.thumb},${t.duration || 0}) ON CONFLICT DO NOTHING`;
  return json({ ok: true });
}
export async function DELETE(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const id = new URL(req.url).searchParams.get('id');
  await sql`DELETE FROM likes WHERE user_id=${uid} AND video_id=${id}`;
  return json({ ok: true });
}
