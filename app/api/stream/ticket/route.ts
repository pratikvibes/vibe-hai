import { createHmac } from 'node:crypto';
import { getUserId, json, unauth } from '@/lib/auth';
import { isRapidApiConfigured } from '@/lib/rapidapi';
import { signStreamUrl } from '@/lib/rapidstream';

export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;
const EXPIRES_IN = 600; // worker ticket: 10 minutes (worker rejects anything longer)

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
  const title = String(body?.title || '').trim().slice(0, 140);
  const artist = String(body?.artist || '').trim().slice(0, 100);
  const dur = Math.max(0, Math.round(Number(body?.duration) || 0));

  const origin = new URL(req.url).origin;

  // 1) our own range proxy (RapidAPI -> JioSaavn). Always available, needs no worker.
  const proxy = signStreamUrl(origin, id, uid);
  if (title) proxy.searchParams.set('title', title);
  if (artist) proxy.searchParams.set('artist', artist);
  if (dur > 0) proxy.searchParams.set('dur', String(dur));
  const proxyUrl = proxy.toString();

  // 2) optional yt-dlp worker (Render)
  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const secret = process.env.MP3_WORKER_SECRET?.trim() || '';
  let workerUrl: string | null = null;
  if (base) {
    const exp = Math.floor(Date.now() / 1000) + EXPIRES_IN;
    const u = new URL('/stream', base.endsWith('/') ? base : `${base}/`);
    u.searchParams.set('id', id);
    u.searchParams.set('uid', String(uid));
    u.searchParams.set('exp', String(exp));
    if (secret) {
      const sig = createHmac('sha256', secret).update(`stream|${id}|${exp}|${uid}`).digest('hex');
      u.searchParams.set('sig', sig);
    }
    workerUrl = u.toString();
  }

  // Which one goes first? The worker has to download the whole file with yt-dlp before it
  // answers (slow + often blocked by YouTube + sleeps on free hosting), so the proxy leads
  // unless you explicitly set STREAM_PRIMARY=worker.
  const proxyFirst = !workerUrl || process.env.STREAM_PRIMARY !== 'worker';
  const primary = proxyFirst || !workerUrl ? proxyUrl : workerUrl;
  const fallback = primary === proxyUrl ? workerUrl : proxyUrl;

  return json({
    ok: true,
    url: primary,
    fallbackUrl: fallback,
    expiresIn: EXPIRES_IN,
    rapidApi: isRapidApiConfigured(),
  });
}
