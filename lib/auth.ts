import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import bcrypt from 'bcryptjs';
const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || 'dev-secret-change-me');
export const hash = (p: string) => bcrypt.hash(p, 10);
export const verify = (p: string, h: string) => bcrypt.compare(p, h);
function cookieOpts() {
  const h = headers();
  const https = h.get('x-forwarded-proto') === 'https' || (h.get('origin') || '').startsWith('https://');
  return { httpOnly: true, sameSite: (https ? 'none' : 'lax') as 'none' | 'lax', secure: https, path: '/' };
}
export async function startSession(userId: number) {
  const t = await new SignJWT({ uid: userId }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('30d').sign(key());
  cookies().set('vh_session', t, { ...cookieOpts(), maxAge: 60 * 60 * 24 * 30 });
}
export const endSession = () => cookies().set('vh_session', '', { ...cookieOpts(), maxAge: 0 });
export async function getUserId(): Promise<number | null> {
  const t = cookies().get('vh_session')?.value;
  if (!t) return null;
  try { return (await jwtVerify(t, key())).payload.uid as number; } catch { return null; }
}
export const json = (d: any, status = 200) => Response.json(d, { status });
export const unauth = () => json({ error: 'Please log in' }, 401);
