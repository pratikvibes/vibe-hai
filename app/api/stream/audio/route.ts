import { json } from '@/lib/auth';
import { loadStreamAudio, serveWithRange, verifyStreamParams } from '@/lib/rapidstream';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;

/**
 * Range-capable audio proxy for the Android app (react-native-track-player).
 * Auth = HMAC-signed URL created by POST /api/stream/ticket.
 * Source = RapidAPI (cached + key rotation + cooldown), then JioSaavn fallback.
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
  const timer = setTimeout(() => ctl.abort(), 55_000);
  const signal = AbortSignal.any([req.signal, ctl.signal]);

  try {
    const audio = await loadStreamAudio(
      id,
      {
        title: (p.get('title') || '').slice(0, 140),
        artist: (p.get('artist') || '').slice(0, 100),
        dur: Math.max(0, Math.round(Number(p.get('dur')) || 0)),
      },
      signal,
    );
    if (!audio) {
      return json({ ok: false, code: 'youtube_failed', error: 'No audio source available for this track.' }, 502);
    }
    return serveWithRange(audio, req.headers.get('range'));
  } catch (err: any) {
    const timedOut = err?.name === 'AbortError';
    return json(
      { ok: false, code: timedOut ? 'timeout' : 'youtube_failed', error: err?.message || 'Stream failed' },
      timedOut ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }
}
