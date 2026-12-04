import { getUserId, json, unauth } from '@/lib/auth';
import { isRapidApiConfigured, iterRapidApiCandidates } from '@/lib/rapidapi';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);

function safeName(title: string, artist: string, id: string) {
  const raw = artist ? `${artist} - ${title || id}` : title || id;
  return (
    raw
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || id
  );
}

function contentDisposition(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function normalizeWorkerUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

async function tryRapidApiStream(
  id: string,
  q: string,
  dur: number,
  title: string,
  artist: string,
  tags: string,
  signal: AbortSignal,
): Promise<Response | null> {
  if (!isRapidApiConfigured()) return null;
  const baseName = safeName(title, artist, id);

  for await (const step of iterRapidApiCandidates(id, q, dur, signal)) {
    if (!step.result?.url) continue;
    try {
      const cdn = await fetch(step.result.url, {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: '*/*',
        },
        signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      });
      if (!cdn.ok || !cdn.body) continue;
      const ct = (cdn.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) continue;

      const isMp3 = step.result.ext === 'mp3' || ct.includes('audio/mpeg');
      const headers = new Headers({
        'Content-Type': isMp3 ? 'audio/mpeg' : cdn.headers.get('content-type') || 'audio/mp4',
        'Content-Disposition': contentDisposition(`${baseName}.mp3`),
        'X-Audio-Format': isMp3 ? 'mp3' : 'raw',
        'X-Download-Mode': isMp3 ? 'worker' : 'fallback',
        'X-Source': `rapidapi:${step.result.provider}`,
        'X-Matched-Title': step.result.title || title || id,
        'Cache-Control': 'no-store',
      });
      if (tags === '1' && isMp3) headers.set('X-Needs-Tags', '1');
      const len = cdn.headers.get('content-length');
      if (len) headers.set('Content-Length', len);

      return new Response(cdn.body, { status: 200, headers });
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal.aborted) throw err;
    }
  }
  return null;
}

export async function GET(req: Request) {
  const uid = await getUserId();
  if (!uid) return unauth();

  const p = new URL(req.url).searchParams;
  const id = (p.get('id') || '').trim();
  const qRaw = (p.get('q') || '192').trim();
  const q = VALID_Q.has(qRaw) ? qRaw : '192';
  const title = (p.get('title') || '').trim().slice(0, 140);
  const artist = (p.get('artist') || '').trim().slice(0, 100);
  const dur = Math.max(0, Math.round(Number(p.get('dur') || p.get('duration') || 0)) || 0);
  const tags = p.get('tags') === '0' ? '0' : '1';
  const fallback = p.get('fallback') === '1' ? '1' : '0';

  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', message: 'Invalid song ID', error: 'Invalid song ID' }, 400);
  }

  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 58000);
  const combinedSignal = AbortSignal.any([req.signal, ctl.signal]);

  if (!base) {
    try {
      if (isRapidApiConfigured()) {
        const rapidResp = await tryRapidApiStream(id, q, dur, title, artist, tags, combinedSignal);
        clearTimeout(timer);
        if (rapidResp) return rapidResp;
        return json(
          {
            ok: false,
            code: 'youtube_failed',
            message: 'All RapidAPI providers failed for this track.',
            error: 'All RapidAPI providers failed',
          },
          502,
        );
      }
      clearTimeout(timer);
      return json(
        {
          ok: false,
          code: 'worker_unconfigured',
          message: 'MP3 worker is not configured on this server.',
          error: 'MP3_WORKER_URL and RAPIDAPI_KEY are not configured.',
        },
        503,
      );
    } catch (err: any) {
      clearTimeout(timer);
      return json(
        {
          ok: false,
          code: err?.name === 'AbortError' ? 'timeout' : 'youtube_failed',
          message: 'RapidAPI download failed.',
          error: err?.message || 'RapidAPI error',
        },
        502,
      );
    }
  }

  try {
    const u = new URL('/mp3', base.endsWith('/') ? base : `${base}/`);
    u.searchParams.set('id', id);
    u.searchParams.set('q', q);
    u.searchParams.set('tags', tags);
    u.searchParams.set('fallback', fallback);
    if (title) u.searchParams.set('title', title);
    if (artist) u.searchParams.set('artist', artist);
    if (dur > 0) u.searchParams.set('dur', String(dur));

    const headers: Record<string, string> = {};
    const sec = process.env.MP3_WORKER_SECRET?.trim();
    if (sec) headers['Authorization'] = `Bearer ${sec}`;

    const r = await fetch(u.toString(), {
      headers,
      signal: combinedSignal,
    });

    if (!r.ok || !r.body) {
      if (r.status >= 500 && isRapidApiConfigured()) {
        const rapidResp = await tryRapidApiStream(id, q, dur, title, artist, tags, combinedSignal).catch(() => null);
        if (rapidResp) {
          clearTimeout(timer);
          return rapidResp;
        }
      }
      const text = await r.text().catch(() => '');
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(text);
        return json(parsed, r.status || 502);
      } catch {
        return json(
          {
            ok: false,
            code: 'youtube_failed',
            message: 'YouTube blocked this download.',
            error: text.slice(0, 200) || 'Worker download failed',
          },
          r.status || 502,
        );
      }
    }

    clearTimeout(timer);
    const baseName = safeName(title, artist, id);
    const outHeaders = new Headers({
      'Content-Type': r.headers.get('content-type') || 'audio/mpeg',
      'Content-Disposition': r.headers.get('content-disposition') || contentDisposition(`${baseName}.mp3`),
      'X-Audio-Format': 'mp3',
      'X-Download-Mode': r.headers.get('x-download-mode') || 'worker',
      'Cache-Control': 'no-store',
    });
    const len = r.headers.get('content-length');
    if (len) outHeaders.set('Content-Length', len);
    const src = r.headers.get('x-source');
    if (src) outHeaders.set('X-Source', src);
    const matched = r.headers.get('x-matched-title');
    if (matched) outHeaders.set('X-Matched-Title', matched);

    return new Response(r.body, { status: 200, headers: outHeaders });
  } catch (err: any) {
    if (err?.name !== 'AbortError' && isRapidApiConfigured()) {
      const rapidResp = await tryRapidApiStream(id, q, dur, title, artist, tags, combinedSignal).catch(() => null);
      if (rapidResp) {
        clearTimeout(timer);
        return rapidResp;
      }
    }
    clearTimeout(timer);
    const timedOut = err?.name === 'AbortError';
    return json(
      {
        ok: false,
        code: timedOut ? 'timeout' : 'youtube_failed',
        message: timedOut ? 'Conversion took too long. Try again.' : 'Could not reach the MP3 worker.',
        error: err?.message || 'Worker request failed',
      },
      502,
    );
  }
}
