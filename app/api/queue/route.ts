import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET() {
  const uid = await getUserId(); if (!uid) return unauth();
  const r = await sql`SELECT items,idx,COALESCE(pos,0) AS pos FROM queue WHERE user_id=${uid}`;
  return json(r[0] || { items: [], idx: 0, pos: 0 });
}
export async function PUT(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { items = [], idx = 0, pos = 0 } = await req.json();
  await sql`INSERT INTO queue(user_id,items,idx,pos) VALUES(${uid},${JSON.stringify(items.slice(0, 700))}::jsonb,${idx},${Math.max(0, Math.floor(pos) || 0)})
            ON CONFLICT (user_id) DO UPDATE SET items=EXCLUDED.items, idx=EXCLUDED.idx, pos=EXCLUDED.pos`;
  return json({ ok: true });
}
/** Light update of just the playing position (also used by sendBeacon when the page closes). */
export async function POST(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const b = await req.json().catch(() => ({}));
  const pos = Math.max(0, Math.floor(Number(b.pos)) || 0), idx = Math.max(0, Math.floor(Number(b.idx)) || 0);
  await sql`UPDATE queue SET pos=${pos} WHERE user_id=${uid} AND idx=${idx}`;
  return json({ ok: true });
}