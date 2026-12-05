import { createHmac, timingSafeEqual } from 'node:crypto';
import { findJioSaavnStrictAudio } from './jiosaavn';
import { invalidateRapidCache, isRapidApiConfigured, iterRapidApiCandidates } from './rapidapi';

/* ------------------------------------------------------------------ *
 * Signed stream tickets for the Android app (ExoPlayer cannot send a
 * Bearer header on every range request, so the URL itself is signed).
 * ------------------------------------------------------------------ */
const secret = () => process.env.AUTH_SECRET || 'dev-secret-change-me';

function sigFor(id: string, exp: number, uid: number | string): string {
  return createHmac('sha256', secret()).update(`audio|${id}|${exp}|${uid}`).digest('hex');
}

export function signStreamUrl(origin: string, id: string, uid: number | string, ttlSec = 3 * 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const u = new URL('/api/stream/audio', origin);
  u.searchParams.set('id', id);
  u.searchParams.set('uid', String(uid));
  u.searchParams.set('exp', String(exp));
  u.searchParams.set('sig', sigFor(id, exp, uid));
  return u;
}

export function verifyStreamParams(p: URLSearchParams): { ok: boolean; reason?: string } {
  const id = p.get('id') || '';
  const uid = p.get('uid') || '';
  const exp = Number(p.get('exp'));
  const sig = p.get('sig') || '';
  if (!id || !uid || !Number.isFinite(exp) || !sig) return { ok: false, reason: 'missing_ticket' };
  if (exp < Math.floor(Date.now() / 1000)) return { ok: false, reason: 'ticket_expired' };
  const want = Buffer.from(sigFor(id, exp, uid), 'hex');
  let got: Buffer;
  try {
    got = Buffer.from(sig, 'hex');
  } catch {
    return { ok: false, reason: 'bad_signature' };
  }
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, reason: 'bad_signature' };
  return { ok: true };
}

/* ------------------------------------------------------------------ *
 * Audio loader: RapidAPI first, JioSaavn (strict match) second.
 * The whole file is held in a small in-memory LRU so that every Range
 * request from the player (seek, buffering, resume after lock-screen)
 * is answered instantly and never depends on a flaky CDN token again.
 * ------------------------------------------------------------------ */
type Audio = { buf: Buffer; mime: string; source: string };

const TTL_MS = 20 * 60_000;
const MAX_ITEMS = 8;
const MAX_BYTES = 40 * 1024 * 1024;
const cache = new Map<string, { at: number; audio: Audio }>();
const loading = new Map<string, Promise<Audio | null>>();

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function readCdn(url: string, signal: AbortSignal, timeoutMs: number): Promise<{ buf: Buffer; mime: string } | null> {
  let host = 'cdn';
  try {
    host = new URL(url).host;
  } catch {}
  const profiles: Record<string, string>[] = [
    { 'User-Agent': UA, Accept: '*/*' },
    { 'User-Agent': UA, Accept: '*/*', Referer: `https://${host}/`, Origin: `https://${host}` },
    { 'User-Agent': UA, Accept: '*/*', Referer: 'https://ytmp3.cc/', Origin: 'https://ytmp3.cc' },
  ];
  for (let i = 0; i < profiles.length; i++) {
    try {
      const r = await fetch(url, {
        redirect: 'follow',
        headers: profiles[i],
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (r.ok && !ct.includes('text/html')) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 20_000 && buf.length <= MAX_BYTES) return { buf, mime: ct || 'audio/mpeg' };
        return null;
      }
      const retryable = r.status === 403 || r.status === 404 || r.status === 429 || r.status >= 500;
      if (!retryable) return null;
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal.aborted) throw err;
    }
    if (i < profiles.length - 1) await new Promise((res) => setTimeout(res, 500 + i * 600));
  }
  return null;
}

function normMime(raw: string, ext?: string): string {
  const m = raw.toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'audio/mpeg';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'audio/mp4';
  if (m.includes('webm')) return 'audio/webm';
  if (m.includes('ogg') || m.includes('opus')) return 'audio/ogg';
  if (ext === 'm4a') return 'audio/mp4';
  if (ext === 'webm') return 'audio/webm';
  return 'audio/mpeg';
}

async function resolveFresh(
  id: string,
  meta: { title?: string; artist?: string; dur?: number },
  signal: AbortSignal,
): Promise<Audio | null> {
  if (isRapidApiConfigured()) {
    for await (const step of iterRapidApiCandidates(id, '192', meta.dur || 0, signal, 30_000)) {
      if (!step.result?.url) continue;
      const got = await readCdn(step.result.url, signal, 20_000);
      if (got) {
        return {
          buf: got.buf,
          mime: normMime(got.mime, step.result.ext),
          source: `rapidapi:${step.result.provider}`,
        };
      }
      invalidateRapidCache(id); // dead link: make sure it is never served again
    }
  }

  if (process.env.FALLBACK_ALLOWED !== '0' && meta.title && (meta.dur || 0) > 0) {
    try {
      const hit = await findJioSaavnStrictAudio(meta.title, meta.artist || '', meta.dur!, 192);
      if (hit?.url) {
        const got = await readCdn(hit.url, signal, 20_000);
        if (got) return { buf: got.buf, mime: normMime(got.mime), source: 'jiosaavn' };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal.aborted) throw err;
    }
  }
  return null;
}

export async function loadStreamAudio(
  id: string,
  meta: { title?: string; artist?: string; dur?: number },
  signal: AbortSignal,
): Promise<Audio | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) {
    cache.delete(id);
    cache.set(id, hit); // refresh LRU position
    return hit.audio;
  }

  let pending = loading.get(id);
  if (!pending) {
    pending = resolveFresh(id, meta, signal)
      .then((audio) => {
        if (audio) {
          cache.set(id, { at: Date.now(), audio });
          while (cache.size > MAX_ITEMS) {
            const oldest = cache.keys().next().value;
            if (oldest === undefined) break;
            cache.delete(oldest);
          }
        }
        return audio;
      })
      .finally(() => loading.delete(id));
    loading.set(id, pending);
  }
  return pending;
}

/* ------------------------------------------------------------------ *
 * Range-capable response (what ExoPlayer / TrackPlayer needs to seek).
 * ------------------------------------------------------------------ */
export function serveWithRange(audio: Audio, rangeHeader: string | null): Response {
  const total = audio.buf.length;
  const base: Record<string, string> = {
    'Content-Type': audio.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=600',
    'X-Source': audio.source,
  };

  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (m && (m[1] || m[2])) {
      let start: number;
      let end: number;
      if (!m[1]) {
        const suffix = Number(m[2]);
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else {
        start = Number(m[1]);
        end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      }
      if (start >= total || start > end) {
        return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${total}` } });
      }
      const chunk = audio.buf.subarray(start, end + 1);
      return new Response(new Uint8Array(chunk), {
        status: 206,
        headers: {
          ...base,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(chunk.length),
        },
      });
    }
  }

  return new Response(new Uint8Array(audio.buf), {
    status: 200,
    headers: { ...base, 'Content-Length': String(total) },
  });
}
