import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import bcrypt from 'bcryptjs';

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || 'dev-secret-change-me');
export const hash = (p: string) => bcrypt.hash(p, 10);
export const verify = (p: string, h: string) => bcrypt.compare(p, h);

function cookieOpts() {
  let isHttps = process.env.NODE_ENV === 'production';
  try {
    const h = headers();
    const proto = h.get('x-forwarded-proto');
    const origin = h.get('origin') || h.get('referer') || '';
    if (proto === 'https' || origin.startsWith('https://')) isHttps = true;
    else if (proto === 'http') isHttps = false;
  } catch {}
  return {
    httpOnly: true,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
    path: '/',
  };
}

export async function signToken(userId: number): Promise<string> {
  return new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('30d')
    .sign(key());
}

export async function startSession(userId: number) {
  const t = await signToken(userId);
  cookies().set('vh_session', t, { ...cookieOpts(), maxAge: 60 * 60 * 24 * 30 });
}

export const endSession = () => cookies().set('vh_session', '', { ...cookieOpts(), maxAge: 0 });

export async function getUserId(): Promise<number | null> {
  let t: string | undefined;
  try {
    const authHeader = headers().get('authorization') || '';
    if (/^Bearer\s+/i.test(authHeader)) {
      const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (bearer) t = bearer;
    }
  } catch {}

  if (!t) {
    t = cookies().get('vh_session')?.value;
  }
  if (!t) return null;
  try {
    return (await jwtVerify(t, key())).payload.uid as number;
  } catch {
    return null;
  }
}

export const json = (d: any, status = 200) => Response.json(d, { status });
export const unauth = () => json({ error: 'Please log in' }, 401);
