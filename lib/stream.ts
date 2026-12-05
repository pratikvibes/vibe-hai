import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeAudioMime, resolveConverterAudioBuffer } from './converters';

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
 * Converter-only audio loader + in-memory LRU byte-range cache.
 * Source: exclusive 3-site converter race (y2mate.gs, mp3convert.org,
 * youtubemp3free.com) with 45s multi-retry budget.
 * ------------------------------------------------------------------ */
type Audio = { buf: Buffer; mime: string; source: string };

const TTL_MS = 20 * 60_000;
const MAX_ITEMS = 8;
const cache = new Map<string, { at: number; audio: Audio }>();
const loading = new Map<string, Promise<Audio | null>>();

async function resolveFresh(id: string, signal: AbortSignal): Promise<Audio | null> {
  const resolved = await resolveConverterAudioBuffer(id, '192', signal, 45_000);
  if (!resolved) return null;
  return {
    buf: resolved.buf,
    mime: normalizeAudioMime(resolved.mime, resolved.result.ext),
    source: `converter:${resolved.result.provider}:${resolved.result.mode}`,
  };
}

export async function loadStreamAudio(id: string, signal: AbortSignal): Promise<Audio | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) {
    cache.delete(id);
    cache.set(id, hit);
    return hit.audio;
  }

  let pending = loading.get(id);
  if (!pending) {
    pending = resolveFresh(id, signal)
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
