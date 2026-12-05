import { createHmac } from 'node:crypto';
import { getUserId, json, unauth } from '@/lib/auth';
import { isRapidApiConfigured } from '@/lib/rapidapi';

export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);
const EXPIRES_IN = 300; // 5 minutes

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
  const qRaw = String(body?.q ?? '192').trim();
  const q = VALID_Q.has(qRaw) ? qRaw : '192';
  const title = String(body?.title || '').trim().slice(0, 140);
  const artist = String(body?.artist || '').trim().slice(0, 100);
  const dur = Math.max(0, Math.round(Number(body?.duration) || 0));
  const tags = body?.tags !== false;
  const fallback = body?.fallback === true || body?.fallback === 1 || body?.fallback === '1';

  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', error: 'Invalid song ID' }, 400);
  }

  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const secret = process.env.MP3_WORKER_SECRET?.trim() || '';
  const scrapersEnabled = process.env.CONVERTER_SCRAPERS !== '0';

  if (!base) {
    if (scrapersEnabled || isRapidApiConfigured()) {
      const origin = new URL(req.url).origin;
      const u = new URL('/api/download/mp3', origin);
      u.searchParams.set('id', id);
      u.searchParams.set('q', q);
      u.searchParams.set('tags', tags ? '1' : '0');
      u.searchParams.set('fallback', fallback ? '1' : '0');
      if (title) u.searchParams.set('title', title);
      if (artist) u.searchParams.set('artist', artist);
      if (dur > 0) u.searchParams.set('dur', String(dur));
      const isApp = req.headers.get('x-client') === 'app';
      return json({
        ok: true,
        url: isApp ? u.toString() : `${u.pathname}${u.search}`,
        expiresIn: EXPIRES_IN,
      });
    }

    return json(
      {
        ok: false,
        code: 'worker_unconfigured',
        error: 'MP3 worker is not configured on this server.',
        workerConfigured: false,
      },
      503,
    );
  }

  const exp = Math.floor(Date.now() / 1000) + EXPIRES_IN;
  const u = new URL('/mp3', base.endsWith('/') ? base : `${base}/`);
  u.searchParams.set('id', id);
  u.searchParams.set('q', q);
  u.searchParams.set('tags', tags ? '1' : '0');
  u.searchParams.set('fallback', fallback ? '1' : '0');
  if (title) u.searchParams.set('title', title);
  if (artist) u.searchParams.set('artist', artist);
  if (dur > 0) u.searchParams.set('dur', String(dur));
  u.searchParams.set('uid', String(uid));
  u.searchParams.set('exp', String(exp));

  if (secret) {
    const sig = createHmac('sha256', secret).update(`${id}|${q}|${exp}|${uid}`).digest('hex');
    u.searchParams.set('sig', sig);
  }

  return json({
    ok: true,
    url: u.toString(),
    expiresIn: EXPIRES_IN,
  });
}
