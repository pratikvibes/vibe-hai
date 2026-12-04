import { sql } from '@/lib/db';
import { hash, startSession, signToken, json } from '@/lib/auth';

export async function POST(req: Request) {
  const { email = '', username = '', password = '' } = await req.json();
  const e = email.trim().toLowerCase();
  const u = username.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) return json({ error: 'Enter a valid email' }, 400);
  if (!/^[a-z0-9_]{3,20}$/.test(u)) return json({ error: 'Username: 3-20 letters, numbers or _' }, 400);
  if (password.length < 8) return json({ error: 'Password needs at least 8 characters' }, 400);
  const dup = await sql`SELECT 1 FROM users WHERE email=${e} OR username=${u}`;
  if (dup.length) return json({ error: 'Email or username already taken' }, 409);
  const r = await sql`INSERT INTO users(email,username,password_hash) VALUES(${e},${u},${await hash(password)}) RETURNING id`;
  const uid = r[0].id;
  await startSession(uid);
  const isApp = req.headers.get('x-client')?.toLowerCase() === 'app';
  const token = isApp ? await signToken(uid) : undefined;
  return json({
    ok: true,
    ...(token ? { token } : {}),
    user: { id: uid, username: u, email: e, avatar: null, display_name: null },
  });
}
