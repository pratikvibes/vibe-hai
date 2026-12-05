import { json } from '@/lib/auth';
import { loadStreamAudio, serveWithRange, verifyStreamParams } from '@/lib/stream';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;

/**
 * Range-capable audio proxy for playback and seeking.
 * Auth = HMAC-signed URL created by POST /api/stream/ticket.
 * Source = Exclusive 3-site converter race (y2mate.gs, mp3convert.org, youtubemp3free.com).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const p = url.searchParams;
  const id = (p.get('id') || '').trim();

  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', error: 'Invalid song ID' }, 400);
  }
  const v = verifyStreamParams(p);
  if (!v.ok) {
    return json({ ok: false, code: 'unauthorized', error: v.reason || 'Unauthorized' }, 401);
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 52_000);
  const signal = AbortSignal.any([req.signal, ctl.signal]);

  try {
    const audio = await loadStreamAudio(id, signal);
    if (!audio) {
      return json(
        {
          ok: false,
          code: 'converter_failed',
          error: 'Could not resolve audio from any converter site for this track.',
        },
        502,
      );
    }
    return serveWithRange(audio, req.headers.get('range'));
  } catch (err: any) {
    const timedOut = err?.name === 'AbortError';
    return json(
      { ok: false, code: timedOut ? 'timeout' : 'converter_failed', error: err?.message || 'Stream failed' },
      timedOut ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }
}
