import { createHmac } from 'node:crypto';
import { getUserId, json, unauth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);
const EXPIRES_IN = 300;
const DEFAULT_PRIMARY_DOWNLOAD_API = 'https://vibe-hai-download.ai.studio';

function normalizeUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
  return `https://${trimmed.replace(/\/+$/, '')}`;
}

function buildPrimaryUrl(
  base: string,
  path: '/api/v1/download' | '/api/v1/prepare',
  opts: { id: string; q: string; title: string; artist: string; dur: number },
): string {
  const u = new URL(path, `${base}/`);
  u.searchParams.set('v', opts.id);
  u.searchParams.set('format', 'mp3');
  u.searchParams.set('bitrate', opts.q);
  if (opts.title) u.searchParams.set('title', opts.title);
  if (opts.artist) u.searchParams.set('artist', opts.artist);
  if (opts.dur > 0) u.searchParams.set('dur', String(opts.dur));
  return u.toString();
}

function buildSecondaryUrl(
  req: Request,
  uid: number,
  opts: { id: string; q: string; title: string; artist: string; dur: number; tags: boolean },
): string {
  const workerBase = normalizeUrl(process.env.MP3_WORKER_URL);
  const secret = process.env.MP3_WORKER_SECRET?.trim() || '';

  if (workerBase) {
    const exp = Math.floor(Date.now() / 1000) + EXPIRES_IN;
    const u = new URL('/mp3', `${workerBase}/`);
    u.searchParams.set('id', opts.id);
    u.searchParams.set('q', opts.q);
    u.searchParams.set('tags', opts.tags ? '1' : '0');
    if (opts.title) u.searchParams.set('title', opts.title);
    if (opts.artist) u.searchParams.set('artist', opts.artist);
    if (opts.dur > 0) u.searchParams.set('dur', String(opts.dur));
    u.searchParams.set('uid', String(uid));
    u.searchParams.set('exp', String(exp));
    if (secret) {
      const sig = createHmac('sha256', secret).update(`${opts.id}|${opts.q}|${exp}|${uid}`).digest('hex');
      u.searchParams.set('sig', sig);
    }
    return u.toString();
  }

  const origin = new URL(req.url).origin;
  const u = new URL('/api/download/mp3', origin);
  u.searchParams.set('id', opts.id);
  u.searchParams.set('q', opts.q);
  u.searchParams.set('tags', opts.tags ? '1' : '0');
  u.searchParams.set('skip_primary', '1');
  if (opts.title) u.searchParams.set('title', opts.title);
  if (opts.artist) u.searchParams.set('artist', opts.artist);
  if (opts.dur > 0) u.searchParams.set('dur', String(opts.dur));
  const isApp = req.headers.get('x-client') === 'app';
  return isApp ? u.toString() : `${u.pathname}${u.search}`;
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
  const forceSecondary = body?.fallback === true;

  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', error: 'Invalid song ID' }, 400);
  }

  const primaryBase = normalizeUrl(process.env.PRIMARY_DOWNLOAD_API_URL) || DEFAULT_PRIMARY_DOWNLOAD_API;
  const primaryUrl = buildPrimaryUrl(primaryBase, '/api/v1/download', { id, q, title, artist, dur });
  const prepareUrl = buildPrimaryUrl(primaryBase, '/api/v1/prepare', { id, q, title, artist, dur });
  const secondaryUrl = buildSecondaryUrl(req, uid, { id, q, title, artist, dur, tags });

  if (forceSecondary) {
    return json({
      ok: true,
      url: secondaryUrl,
      prepareUrl: null,
      primaryBase,
      fallbackUrl: null,
      provider: 'secondary',
      expiresIn: EXPIRES_IN,
    });
  }

  return json({
    ok: true,
    url: primaryUrl,
    prepareUrl,
    primaryBase,
    fallbackUrl: secondaryUrl,
    provider: 'primary',
    expiresIn: EXPIRES_IN,
  });
}
