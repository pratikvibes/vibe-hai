import { sql } from '@/lib/db';
import { getUserId, json, unauth, hash, verify, endSession } from '@/lib/auth';
export const dynamic = 'force-dynamic';

const PUBLIC = (r: any) => ({ id: r.id, username: r.username, email: r.email, avatar: r.avatar ?? null, display_name: r.display_name ?? null });

/** Update profile: any of display_name, username, email, avatar (image data URL or null), and password. */
export async function PATCH(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const b = await req.json();
  const me = (await sql`SELECT * FROM users WHERE id=${uid}`)[0];
  if (!me) return unauth();

  if (b.new_password !== undefined) {
    if (!(await verify(String(b.current_password || ''), me.password_hash))) return json({ error: 'Current password is wrong' }, 400);
    if (String(b.new_password).length < 8) return json({ error: 'New password needs at least 8 characters' }, 400);
    await sql`UPDATE users SET password_hash=${await hash(String(b.new_password))} WHERE id=${uid}`;
  }
  if (b.username !== undefined) {
    const u = String(b.username).trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(u)) return json({ error: 'Username: 3-20 letters, numbers or _' }, 400);
    if ((await sql`SELECT 1 FROM users WHERE username=${u} AND id<>${uid}`).length) return json({ error: 'That username is taken' }, 409);
    await sql`UPDATE users SET username=${u} WHERE id=${uid}`;
  }
  if (b.email !== undefined) {
    const e = String(b.email).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return json({ error: 'Enter a valid email' }, 400);
    if ((await sql`SELECT 1 FROM users WHERE email=${e} AND id<>${uid}`).length) return json({ error: 'That email is already used' }, 409);
    await sql`UPDATE users SET email=${e} WHERE id=${uid}`;
  }
  if (b.display_name !== undefined) {
    const d = String(b.display_name || '').trim().slice(0, 40);
    await sql`UPDATE users SET display_name=${d || null} WHERE id=${uid}`;
  }
  if (b.avatar !== undefined) {
    const a = b.avatar === null ? null : String(b.avatar);
    if (a !== null && (!/^data:image\/(jpeg|png|webp);base64,/.test(a) || a.length > 400_000)) return json({ error: 'Use a smaller JPG, PNG or WebP image' }, 400);
    await sql`UPDATE users SET avatar=${a} WHERE id=${uid}`;
  }
  const r = await sql`SELECT id,username,email,avatar,display_name FROM users WHERE id=${uid}`;
  return json({ ok: true, user: PUBLIC(r[0]) });
}

/** body.what = 'history' clears listening history. body.what = 'account' deletes everything (password needed). */
export async function DELETE(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const { what, password = '' } = await req.json().catch(() => ({}));
  if (what === 'history') { await sql`DELETE FROM history WHERE user_id=${uid}`; return json({ ok: true }); }
  if (what === 'account') {
    const me = (await sql`SELECT password_hash FROM users WHERE id=${uid}`)[0];
    if (!me || !(await verify(String(password), me.password_hash))) return json({ error: 'Password is wrong' }, 400);
    await sql`DELETE FROM users WHERE id=${uid}`; // playlists, likes, queue, history cascade
    endSession();
    return json({ ok: true });
  }
  return json({ error: 'Nothing to do' }, 400);
}
