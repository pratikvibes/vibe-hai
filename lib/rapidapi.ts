export type RapidProviderId =
  | 'youtube-mp36'
  | 'youtube-mp3-2025'
  | 'youtube-mp3-audio-video-downloader';

export interface RapidAudioResult {
  provider: RapidProviderId;
  host: string;
  url: string;
  ext: 'mp3' | 'm4a' | 'webm' | 'audio';
  title?: string;
  durationSec?: number;
}

export interface RapidAttempt {
  provider: RapidProviderId;
  host: string;
  ok: boolean;
  reason?: string;
  ms: number;
}

const DEFAULT_ORDER: RapidProviderId[] = [
  'youtube-mp36',
  'youtube-mp3-2025',
  'youtube-mp3-audio-video-downloader',
];

const KEY_ENV_MAP: Record<RapidProviderId, string> = {
  'youtube-mp36': 'RAPIDAPI_KEY_1',
  'youtube-mp3-2025': 'RAPIDAPI_KEY_2',
  'youtube-mp3-audio-video-downloader': 'RAPIDAPI_KEY_3',
};

const HOST_MAP: Record<RapidProviderId, string> = {
  'youtube-mp36': 'youtube-mp36.p.rapidapi.com',
  'youtube-mp3-2025': 'youtube-mp3-2025.p.rapidapi.com',
  'youtube-mp3-audio-video-downloader': 'youtube-mp3-audio-video-downloader.p.rapidapi.com',
};

function getProviderKey(id: RapidProviderId): string {
  const specific = process.env[KEY_ENV_MAP[id]]?.trim();
  if (specific) return specific;
  return process.env.RAPIDAPI_KEY?.trim() || '';
}

export function getActiveRapidProviders(): RapidProviderId[] {
  const raw = process.env.RAPIDAPI_PROVIDERS?.trim();
  const list = raw
    ? (raw
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is RapidProviderId => s in HOST_MAP) as RapidProviderId[])
    : DEFAULT_ORDER;
  const order = list.length > 0 ? list : DEFAULT_ORDER;
  return order.filter((p) => Boolean(getProviderKey(p)));
}

export function isRapidApiConfigured(): boolean {
  return getActiveRapidProviders().length > 0;
}

function parseDurationSec(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Math.round(Number(trimmed));
      return n > 0 ? n : undefined;
    }
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.length >= 2 && parts.length <= 3 && parts.every((n) => Number.isFinite(n))) {
      const sec = parts.reduce((acc, n) => acc * 60 + n, 0);
      return sec > 0 ? Math.round(sec) : undefined;
    }
  }
  return undefined;
}

function extractDirectLink(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') {
    const s = data.trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }
  const cand =
    data.link ||
    data.linkDownload ||
    data.mp3_url ||
    data.mp3Url ||
    data.mp3 ||
    data.m4a ||
    data.dl ||
    data.download_url ||
    data.downloadUrl ||
    data.download ||
    data.file ||
    data.url ||
    data.data?.link ||
    data.data?.linkDownload ||
    data.data?.mp3_url ||
    data.data?.download_url ||
    data.data?.downloadUrl ||
    data.data?.url ||
    data.result?.link ||
    data.result?.url ||
    '';
  return typeof cand === 'string' && /^https?:\/\//i.test(cand.trim()) ? cand.trim() : '';
}

function extractAudioFromCollections(d: any): { url: string; ext: RapidAudioResult['ext'] } | null {
  if (!d || typeof d !== 'object') return null;

  const listSources = [
    ...(Array.isArray(d?.audios?.items) ? d.audios.items : []),
    ...(Array.isArray(d?.data?.audios?.items) ? d.data.audios.items : []),
    ...(Array.isArray(d?.audios) ? d.audios : []),
    ...(Array.isArray(d?.audio) ? d.audio : []),
    ...(Array.isArray(d?.adaptiveFormats) ? d.adaptiveFormats : []),
    ...(Array.isArray(d?.formats) ? d.formats : []),
    ...(Array.isArray(d?.streams) ? d.streams : []),
    ...(Array.isArray(d?.links) ? d.links : []),
  ];

  const valid = listSources
    .filter((f: any) => {
      const u = f?.url || f?.link || f?.downloadUrl;
      if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) return false;
      const mime = String(f?.mimeType || f?.type || f?.ext || f?.format || '').toLowerCase();
      if (mime.includes('video/') && !mime.includes('audio')) return false;
      return (
        mime.includes('audio') ||
        mime.includes('mp3') ||
        mime.includes('m4a') ||
        mime.includes('opus') ||
        mime.includes('aac') ||
        !!f?.audioQuality ||
        !!f?.audioSampleRate ||
        Array.isArray(d?.audios?.items) ||
        Array.isArray(d?.audios)
      );
    })
    .sort((a: any, b: any) => {
      const aStr = String(a?.ext || a?.mimeType || a?.format || '').toLowerCase();
      const bStr = String(b?.ext || b?.mimeType || b?.format || '').toLowerCase();
      const aMp3 = aStr.includes('mp3') ? 2 : aStr.includes('m4a') || aStr.includes('mp4') ? 1 : 0;
      const bMp3 = bStr.includes('mp3') ? 2 : bStr.includes('m4a') || bStr.includes('mp4') ? 1 : 0;
      if (aMp3 !== bMp3) return bMp3 - aMp3;
      const aBps = Number(a?.bitrate) || parseInt(String(a?.quality || '0'), 10) || 0;
      const bBps = Number(b?.bitrate) || parseInt(String(b?.quality || '0'), 10) || 0;
      return bBps - aBps;
    });

  const pick = valid[0];
  if (!pick) return null;
  const u = (pick.url || pick.link || pick.downloadUrl).trim();
  const mime = String(pick.ext || pick.mimeType || pick.format || '').toLowerCase();
  const ext: RapidAudioResult['ext'] = mime.includes('mp3')
    ? 'mp3'
    : mime.includes('m4a') || mime.includes('mp4')
      ? 'm4a'
      : mime.includes('webm')
        ? 'webm'
        : 'audio';
  return { url: u, ext };
}

function abortAfter(ms: number, parent?: AbortSignal): AbortSignal {
  const t = AbortSignal.timeout(ms);
  return parent ? AbortSignal.any([parent, t]) : t;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchRapidJsonOrText(
  url: string,
  host: string,
  key: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ ok: boolean; status: number; data?: any; text?: string; reason?: string }> {
  try {
    const r = await fetch(url, {
      method: 'GET',
      headers: {
        'X-RapidAPI-Key': key,
        'X-RapidAPI-Host': host,
        Accept: 'application/json, text/plain, */*',
      },
      signal: abortAfter(timeoutMs, signal),
    });
    const text = await r.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {}
    if (!r.ok) {
      const msg = (data?.message || data?.error || text || '').toString().slice(0, 120);
      const reason =
        r.status === 401 || r.status === 403
          ? 'not_subscribed_or_auth'
          : r.status === 429
            ? 'rate_limited'
            : `http_${r.status}${msg ? `:${msg}` : ''}`;
      return { ok: false, status: r.status, data, text, reason };
    }
    return { ok: true, status: r.status, data, text };
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal?.aborted) throw err;
    return {
      ok: false,
      status: 0,
      reason: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'network_error',
    };
  }
}

// 1. niketagup / youtube-mp36 -> "Get MP3"
async function queryYoutubeMp36(
  id: string,
  key: string,
  signal?: AbortSignal,
): Promise<{ result?: RapidAudioResult; reason?: string }> {
  const host = HOST_MAP['youtube-mp36'];
  const url = `https://${host}/dl?id=${encodeURIComponent(id)}`;
  const waits = [1200, 1500, 2000, 2200, 2500];

  for (let i = 0; i <= waits.length; i++) {
    const res = await fetchRapidJsonOrText(url, host, key, 10000, signal);
    if (!res.ok) return { reason: res.reason };
    const d = res.data;
    const status = String(d?.status || '').toLowerCase();
    const link = extractDirectLink(d);
    if ((status === 'ok' || status === 'success' || !status) && link) {
      return {
        result: {
          provider: 'youtube-mp36',
          host,
          url: link,
          ext: 'mp3',
          title: typeof d?.title === 'string' ? d.title : undefined,
          durationSec: parseDurationSec(d?.duration || d?.lengthSeconds),
        },
      };
    }
    if (status === 'processing' && i < waits.length) {
      await sleep(waits[i], signal);
      continue;
    }
    return { reason: d?.msg || d?.message || status || 'no_link' };
  }
  return { reason: 'processing_timeout' };
}

// 2. nguyenmanhict-MuTUtGWD7K / youtube-mp3-2025 -> "Download/Stream M4A (G)"
async function queryYoutubeMp32025(
  id: string,
  q: string,
  key: string,
  signal?: AbortSignal,
): Promise<{ result?: RapidAudioResult; reason?: string }> {
  const host = HOST_MAP['youtube-mp3-2025'];
  const ytUrl = `https://www.youtube.com/watch?v=${id}`;
  const candidates = [
    `https://${host}/download-m4a?id=${encodeURIComponent(id)}`,
    `https://${host}/download/m4a?id=${encodeURIComponent(id)}`,
    `https://${host}/download-m4a?url=${encodeURIComponent(ytUrl)}`,
    `https://${host}/convert?id=${encodeURIComponent(id)}&quality=${encodeURIComponent(`${q}kbps`)}`,
    `https://${host}/download?id=${encodeURIComponent(id)}`,
  ];

  let lastReason = 'no_link';
  for (const url of candidates) {
    const res = await fetchRapidJsonOrText(url, host, key, 12000, signal);
    if (!res.ok) {
      lastReason = res.reason || 'failed';
      if (res.status === 404) continue;
      return { reason: lastReason };
    }
    const link = extractDirectLink(res.data) || extractDirectLink(res.text);
    const col = !link ? extractAudioFromCollections(res.data) : null;
    const finalUrl = link || col?.url;
    if (finalUrl) {
      const fmt = String(res.data?.format || col?.ext || '').toLowerCase();
      const ext: RapidAudioResult['ext'] = fmt.includes('mp3')
        ? 'mp3'
        : fmt.includes('m4a') || url.includes('m4a')
          ? 'm4a'
          : 'audio';
      return {
        result: {
          provider: 'youtube-mp3-2025',
          host,
          url: finalUrl,
          ext,
          title: typeof res.data?.title === 'string' ? res.data.title : undefined,
          durationSec: parseDurationSec(res.data?.duration || res.data?.lengthSeconds),
        },
      };
    }
    lastReason = res.data?.message || res.data?.error || 'no_link';
  }
  return { reason: lastReason };
}

// 3. nikzeferis / youtube-mp3-audio-video-downloader -> "Get Video Information"
async function queryNikzeferisDownloader(
  id: string,
  key: string,
  signal?: AbortSignal,
): Promise<{ result?: RapidAudioResult; reason?: string }> {
  const host = HOST_MAP['youtube-mp3-audio-video-downloader'];
  const ytUrl = `https://www.youtube.com/watch?v=${id}`;
  const candidates = [
    `https://${host}/get_video_info/${encodeURIComponent(id)}`,
    `https://${host}/get_video_info?id=${encodeURIComponent(id)}`,
    `https://${host}/get-mp3?id=${encodeURIComponent(id)}`,
    `https://${host}/${encodeURIComponent(id)}`,
    `https://${host}/download-mp3?url=${encodeURIComponent(ytUrl)}`,
  ];

  let lastReason = 'no_audio_stream';
  for (const url of candidates) {
    const res = await fetchRapidJsonOrText(url, host, key, 12000, signal);
    if (!res.ok) {
      lastReason = res.reason || 'failed';
      if (res.status === 404) continue;
      return { reason: lastReason };
    }

    const d = res.data?.data || res.data;
    const direct = extractDirectLink(d) || extractDirectLink(res.text);
    const col = extractAudioFromCollections(d) || extractAudioFromCollections(res.data);
    const finalUrl = col?.url || direct;
    if (finalUrl) {
      return {
        result: {
          provider: 'youtube-mp3-audio-video-downloader',
          host,
          url: finalUrl,
          ext: col?.ext || (finalUrl.includes('.mp3') ? 'mp3' : 'audio'),
          title: typeof d?.title === 'string' ? d.title : undefined,
          durationSec: parseDurationSec(d?.duration || d?.lengthSeconds || d?.length_seconds),
        },
      };
    }
    lastReason = d?.message || d?.error || 'no_audio_stream';
  }
  return { reason: lastReason };
}

export async function* iterRapidApiCandidates(
  id: string,
  q: string,
  expectedDurSec = 0,
  signal?: AbortSignal,
): AsyncGenerator<{ result?: RapidAudioResult; attempt: RapidAttempt }> {
  const providers = getActiveRapidProviders();
  for (const p of providers) {
    if (signal?.aborted) return;
    const key = getProviderKey(p);
    const host = HOST_MAP[p];
    const t0 = Date.now();
    let out: { result?: RapidAudioResult; reason?: string } = {};

    if (p === 'youtube-mp36') out = await queryYoutubeMp36(id, key, signal);
    else if (p === 'youtube-mp3-2025') out = await queryYoutubeMp32025(id, q, key, signal);
    else if (p === 'youtube-mp3-audio-video-downloader') out = await queryNikzeferisDownloader(id, key, signal);

    const ms = Date.now() - t0;
    if (out.result) {
      if (
        expectedDurSec > 0 &&
        out.result.durationSec &&
        Math.abs(out.result.durationSec - expectedDurSec) > 15
      ) {
        yield {
          attempt: {
            provider: p,
            host,
            ok: false,
            reason: `duration_mismatch(${out.result.durationSec}s vs ${expectedDurSec}s)`,
            ms,
          },
        };
        continue;
      }
      yield {
        result: out.result,
        attempt: { provider: p, host, ok: true, ms },
      };
    } else {
      yield {
        attempt: { provider: p, host, ok: false, reason: out.reason || 'failed', ms },
      };
    }
  }
}
