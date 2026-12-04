import { createHmac } from 'node:crypto';
import { getUserId, json, unauth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;
const EXPIRES_IN = 600; // 10 minutes

function normalizeWorkerUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function POST(req: Request) {
  const uid = await getUserId();
  if (!uid) return unauth();

  const body = await req.json().catch(() => null);
  const id = String(body?.id || '').trim();
  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', error: 'Invalid song ID' }, 400);
  }

  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const secret = process.env.MP3_WORKER_SECRET?.trim() || '';
  if (!base) {
    return json(
      { ok: false, code: 'worker_unconfigured', error: 'Audio stream worker is not configured.' },
      503,
    );
  }

  const exp = Math.floor(Date.now() / 1000) + EXPIRES_IN;
  const u = new URL('/stream', base.endsWith('/') ? base : `${base}/`);
  u.searchParams.set('id', id);
  u.searchParams.set('uid', String(uid));
  u.searchParams.set('exp', String(exp));

  if (secret) {
    const sig = createHmac('sha256', secret).update(`stream|${id}|${exp}|${uid}`).digest('hex');
    u.searchParams.set('sig', sig);
  }

  return json({
    ok: true,
    url: u.toString(),
    expiresIn: EXPIRES_IN,
  });
}
