import { sql } from '@/lib/db'; import { verify, startSession, json } from '@/lib/auth';
export async function POST(req: Request) {
  const { id = '', password = '' } = await req.json();
  const k = id.trim().toLowerCase();
  const r = await sql`SELECT * FROM users WHERE email=${k} OR username=${k}`;
  if (!r.length || !(await verify(password, r[0].password_hash))) return json({ error: 'Wrong email/username or password' }, 401);
  await startSession(r[0].id);
  return json({ ok: true, user: { id: r[0].id, username: r[0].username, email: r[0].email, avatar: r[0].avatar ?? null, display_name: r[0].display_name ?? null } });
}
