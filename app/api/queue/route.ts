import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET() {
  const uid = await getUserId(); if (!uid) return unauth();
  const r = await sql`SELECT items,idx FROM queue WHERE user_id=${uid}`;
  return json(r[0] || { items: [], idx: 0 });
}
export async function PUT(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { items = [], idx = 0 } = await req.json();
  await sql`INSERT INTO queue(user_id,items,idx) VALUES(${uid},${JSON.stringify(items.slice(0, 300))}::jsonb,${idx})
            ON CONFLICT (user_id) DO UPDATE SET items=EXCLUDED.items, idx=EXCLUDED.idx`;
  return json({ ok: true });
}
