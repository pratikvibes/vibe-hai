import { sql } from '@/lib/db'; import { getUserId, json } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET() {
  const uid = await getUserId(); if (!uid) return json({ user: null });
  const r = await sql`SELECT id,username,email,avatar,display_name,created_at AS joined FROM users WHERE id=${uid}`;
  return json({ user: r[0] || null });
}
