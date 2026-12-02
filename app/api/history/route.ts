import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { id, title, artist, seconds } = await req.json();
  await sql`INSERT INTO history(user_id,video_id,title,artist,seconds) VALUES(${uid},${id},${title},${artist},${seconds || 30})`;
  return json({ ok: true });
}
