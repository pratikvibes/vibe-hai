import { getUserId, json, unauth } from '@/lib/auth';
import { getConverterHealth, raceConverterSitesHttp, type ConverterResult } from '@/lib/converters';
import { findJioSaavnStrictAudio } from '@/lib/jiosaavn';
import { invalidateRapidCache, isRapidApiConfigured, iterRapidApiCandidates } from '@/lib/rapidapi';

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

function isConverterScrapingEnabled(): boolean {
  return process.env.CONVERTER_SCRAPERS !== '0';
}

function buildConverterResponse(
  result: ConverterResult,
  cdn: Response,
  id: string,
  title: string,
  artist: string,
  tags: string,
): Response {
  const baseName = safeName(title || result.title || '', artist, id);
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

async function fetchCdnWithRetry(url: string, signal: AbortSignal): Promise<Response | null> {
  let host = 'cdn';
  try {
    host = new URL(url).host;
  } catch {}
  const profiles: Record<string, string>[] = [
    {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: '*/*',
    },
    {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: '*/*',
      Referer: `https://${host}/`,
      Origin: `https://${host}`,
    },
    {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: '*/*',
      Referer: 'https://ytmp3.cc/',
      Origin: 'https://ytmp3.cc',
    },
  ];
  const delays = [600, 1200];

  for (let i = 0; i < profiles.length; i++) {
    try {
      const cdn = await fetch(url, {
        redirect: 'follow',
        headers: profiles[i],
        signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
      });
      if (cdn.ok && cdn.body) {
        const ct = (cdn.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('text/html')) return cdn;
      }
      if ((cdn.status === 403 || cdn.status === 404 || cdn.status === 429 || cdn.status >= 500) && i < profiles.length - 1) {
        await new Promise((r) => setTimeout(r, delays[i]));
        continue;
      }
      return null;
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal.aborted) throw err;
      if (i < profiles.length - 1) {
        await new Promise((r) => setTimeout(r, delays[i]));
        continue;
      }
      return null;
    }
  }
  return null;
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
    const cdn = await fetchCdnWithRetry(step.result.url, signal);
    if (!cdn || !cdn.body) {
      // the cached / fresh link is dead -> never serve it again, let the next provider try
      invalidateRapidCache(id);
      continue;
    }

    const ct = (cdn.headers.get('content-type') || '').toLowerCase();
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
  }
  return null;
}

async function tryJioSaavnStream(
  id: string,
  q: string,
  dur: number,
  title: string,
  artist: string,
  signal: AbortSignal,
): Promise<Response | null> {
  if (process.env.FALLBACK_ALLOWED === '0' || !title || dur <= 0) return null;
  const hit = await findJioSaavnStrictAudio(title, artist, dur, Number(q) || 192);
  if (!hit?.url) return null;
  try {
    const r = await fetch(hit.url, {
      redirect: 'follow',
      signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
    });
    if (!r.ok || !r.body) return null;
    const baseName = safeName(title, artist, id);
    const headers = new Headers({
      'Content-Type': r.headers.get('content-type') || 'audio/mp4',
      'Content-Disposition': contentDisposition(`${baseName}.mp3`),
      'X-Audio-Format': 'raw',
      'X-Download-Mode': 'fallback',
      'X-Source': 'jiosaavn',
      'X-Matched-Title': hit.matchedTitle || title,
      'Cache-Control': 'no-store',
    });
    const len = r.headers.get('content-length');
    if (len) headers.set('Content-Length', len);
    return new Response(r.body, { status: 200, headers });
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return null;
  }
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

  if (!VALID_ID.test(id)) {
    return json({ ok: false, code: 'invalid_id', message: 'Invalid song ID', error: 'Invalid song ID' }, 400);
  }

  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 58000);
  const combinedSignal = AbortSignal.any([req.signal, ctl.signal]);

  // Priority 1: Next.js Smart-HTTP Parallel Converter Race (y2mate.gs || mp3convert.org || youtubemp3free.com)
  let httpRaceAttempts: any[] = [];
  let skipHttpOnWorker = false;
  if (isConverterScrapingEnabled()) {
    try {
      const race = await raceConverterSitesHttp(id, q, combinedSignal, base ? 11_000 : 16_000);
      httpRaceAttempts = race.attempts;
      if (race.winner) {
        clearTimeout(timer);
        return buildConverterResponse(race.winner.result, race.winner.stream, id, title, artist, tags);
      }
      skipHttpOnWorker = !race.needsPlaywright ? false : true;
    } catch (err: any) {
      if (err?.name === 'AbortError' && req.signal.aborted) {
        clearTimeout(timer);
        return json({ ok: false, code: 'aborted', message: 'Download canceled' }, 499);
      }
    }
  }

  if (!base) {
    try {
      // Priority 2: RapidAPI chain
      if (isRapidApiConfigured()) {
        const rapidResp = await tryRapidApiStream(id, q, dur, title, artist, tags, combinedSignal);
        if (rapidResp) {
          clearTimeout(timer);
          return rapidResp;
        }
      }
      // Priority 3: Strict JioSaavn fallback
      const jioResp = await tryJioSaavnStream(id, q, dur, title, artist, combinedSignal);
      clearTimeout(timer);
      if (jioResp) return jioResp;

      return json(
        {
          ok: false,
          code: 'youtube_failed',
          message: 'Could not download MP3 from converters, RapidAPI, or JioSaavn for this track.',
          error: 'Converter race, RapidAPI, and JioSaavn failed',
          attempts: httpRaceAttempts,
          converterHealth: getConverterHealth(),
        },
        422,
      );
    } catch (err: any) {
      clearTimeout(timer);
      return json(
        {
          ok: false,
          code: err?.name === 'AbortError' ? 'timeout' : 'youtube_failed',
          message: 'Download failed.',
          error: err?.message || 'Download error',
        },
        502,
      );
    }
  }

  try {
    // Delegate to Docker worker for Playwright render fallback + ffmpeg encoding -> RapidAPI -> JioSaavn
    const u = new URL('/mp3', base.endsWith('/') ? base : `${base}/`);
    u.searchParams.set('id', id);
    u.searchParams.set('q', q);
    u.searchParams.set('tags', tags);
    if (skipHttpOnWorker) u.searchParams.set('skip_http', '1');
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
      if (r.status >= 500) {
        if (isRapidApiConfigured()) {
          const rapidResp = await tryRapidApiStream(id, q, dur, title, artist, tags, combinedSignal).catch(() => null);
          if (rapidResp) {
            clearTimeout(timer);
            return rapidResp;
          }
        }
        const jioResp = await tryJioSaavnStream(id, q, dur, title, artist, combinedSignal).catch(() => null);
        if (jioResp) {
          clearTimeout(timer);
          return jioResp;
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
            message: 'Could not download MP3 for this track.',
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
    if (err?.name !== 'AbortError') {
      if (isRapidApiConfigured()) {
        const rapidResp = await tryRapidApiStream(id, q, dur, title, artist, tags, combinedSignal).catch(() => null);
        if (rapidResp) {
          clearTimeout(timer);
          return rapidResp;
        }
      }
      const jioResp = await tryJioSaavnStream(id, q, dur, title, artist, combinedSignal).catch(() => null);
      if (jioResp) {
        clearTimeout(timer);
        return jioResp;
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
