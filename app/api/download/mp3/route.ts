import { getUserId, json, unauth } from '@/lib/auth';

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
  if (!base) {
    return json(
      {
        ok: false,
        code: 'worker_unconfigured',
        message: 'MP3 worker is not configured on this server.',
        error: 'MP3_WORKER_URL is not configured.',
      },
      503,
    );
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 58000);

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
      signal: AbortSignal.any([req.signal, ctl.signal]),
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
