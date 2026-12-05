import { getUserId, json, unauth } from '@/lib/auth';
import {
  getConverterHealth,
  isRemoteBrowserConfigured,
  raceConverterSites,
  type ConverterResult,
} from '@/lib/converters';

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

function buildConverterResponse(
  result: ConverterResult,
  payload: { stream?: Response; audio?: { buf: Buffer; mime: string } },
  id: string,
  title: string,
  artist: string,
  tags: string,
): Response {
  const baseName = safeName(title || result.title || '', artist, id);

  if (payload.audio) {
    const isMp3 = result.ext === 'mp3' || payload.audio.mime.includes('mpeg');
    const headers = new Headers({
      'Content-Type': isMp3 ? 'audio/mpeg' : payload.audio.mime,
      'Content-Disposition': contentDisposition(`${baseName}.mp3`),
      'Content-Length': String(payload.audio.buf.length),
      'X-Audio-Format': isMp3 ? 'mp3' : 'raw',
      'X-Download-Mode': isMp3 ? 'worker' : 'fallback',
      'X-Source': `converter:${result.provider}:${result.mode}`,
      'X-Matched-Title': result.title || title || id,
      'Cache-Control': 'no-store',
    });
    if (tags === '1' && isMp3) headers.set('X-Needs-Tags', '1');
    return new Response(new Uint8Array(payload.audio.buf), { status: 200, headers });
  }

  const cdn = payload.stream!;
  const ct = (cdn.headers.get('content-type') || '').toLowerCase();
  const isMp3 = result.ext === 'mp3' || ct.includes('audio/mpeg');
  const headers = new Headers({
    'Content-Type': isMp3 ? 'audio/mpeg' : cdn.headers.get('content-type') || 'audio/mp4',
    'Content-Disposition': contentDisposition(`${baseName}.mp3`),
    'X-Audio-Format': isMp3 ? 'mp3' : 'raw',
    'X-Download-Mode': isMp3 ? 'worker' : 'fallback',
    'X-Source': `converter:${result.provider}:${result.mode}`,
    'X-Matched-Title': result.title || title || id,
    'Cache-Control': 'no-store',
  });
  if (tags === '1' && isMp3) headers.set('X-Needs-Tags', '1');
  const len = cdn.headers.get('content-length');
  if (len) headers.set('Content-Length', len);
  return new Response(cdn.body, { status: 200, headers });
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
  const tags = p.get('tags') === '0' ? '0' : '1';

  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', message: 'Invalid song ID', error: 'Invalid song ID' }, 400);
  }

  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const remoteConfigured = isRemoteBrowserConfigured();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 56_000);
  const combinedSignal = AbortSignal.any([req.signal, ctl.signal]);

  // Phase 1: If no worker OR Remote Browser API is configured on Next.js, run full 45s 3-wave converter race here.
  // If worker IS configured without remote browser here, run fast 9s HTTP check then delegate Playwright + retry waves to worker.
  const localBudget = !base || remoteConfigured ? 45_000 : 9_500;
  let localAttempts: any[] = [];
  let skipHttpOnWorker = false;

  try {
    const race = await raceConverterSites(id, q, combinedSignal, localBudget);
    localAttempts = race.attempts;
    if (race.winner) {
      clearTimeout(timer);
      return buildConverterResponse(race.winner.result, race.winner, id, title, artist, tags);
    }
    skipHttpOnWorker = race.needsRender;
  } catch (err: any) {
    if (err?.name === 'AbortError' && req.signal.aborted) {
      clearTimeout(timer);
      return json({ ok: false, code: 'aborted', message: 'Download canceled' }, 499);
    }
  }

  if (!base) {
    clearTimeout(timer);
    return json(
      {
        ok: false,
        code: 'converter_failed',
        message: 'Could not extract MP3 from y2mate.gs, mp3convert.org, or youtubemp3free.com.',
        error: 'All 3 converter sites failed or timed out within 45s',
        attempts: localAttempts,
        converterHealth: getConverterHealth(),
        remoteBrowserConfigured: remoteConfigured,
      },
      422,
    );
  }

  try {
    // Phase 2: Delegate to Docker worker (Stealth Playwright pool + 45s retry + ffmpeg MP3/ID3 tagging)
    const u = new URL('/mp3', base.endsWith('/') ? base : `${base}/`);
    u.searchParams.set('id', id);
    u.searchParams.set('q', q);
    u.searchParams.set('tags', tags);
    if (skipHttpOnWorker) u.searchParams.set('skip_http', '1');
    if (title) u.searchParams.set('title', title);
    if (artist) u.searchParams.set('artist', artist);

    const headers: Record<string, string> = {};
    const sec = process.env.MP3_WORKER_SECRET?.trim();
    if (sec) headers['Authorization'] = `Bearer ${sec}`;

    const r = await fetch(u.toString(), {
      headers,
      signal: combinedSignal,
    });

    if (!r.ok || !r.body) {
      const text = await r.text().catch(() => '');
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(text);
        return json(parsed, r.status || 502);
      } catch {
        return json(
          {
            ok: false,
            code: 'converter_failed',
            message: 'Could not extract MP3 from converter sites.',
            error: text.slice(0, 200) || 'Worker converter download failed',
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
    clearTimeout(timer);
    const timedOut = err?.name === 'AbortError';
    return json(
      {
        ok: false,
        code: timedOut ? 'timeout' : 'converter_failed',
        message: timedOut ? 'Conversion took too long. Try again.' : 'Could not reach the converter render worker.',
        error: err?.message || 'Worker request failed',
      },
      502,
    );
  }
}
