import { getUserId, json, unauth } from '@/lib/auth';
import { findWideAudioFallback } from '@/lib/audioSources';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);
const UA_WEB =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface AudioCandidate {
  url: string;
  mime: string;
  bitrate: number;
  headers?: Record<string, string>;
}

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

/**
 * Read initial bytes from an upstream body and verify it is real audio (not empty, HTML, or JSON).
 * Returns a new ReadableStream that yields the verified initial chunk followed by the rest of the stream.
 */
async function verifyAndWrapStream(
  body: ReadableStream<Uint8Array>,
  expected: 'mp3' | 'raw',
  minBytes = 1024,
): Promise<ReadableStream<Uint8Array> | null> {
  const reader = body.getReader();
  const initialChunks: Uint8Array[] = [];
  let initialLen = 0;

  try {
    while (initialLen < minBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        initialChunks.push(value);
        initialLen += value.byteLength;
      }
    }
  } catch {
    try { await reader.cancel(); } catch {}
    return null;
  }

  if (initialLen < minBytes) {
    try { await reader.cancel(); } catch {}
    return null;
  }

  const head = new Uint8Array(initialLen);
  let off = 0;
  for (const c of initialChunks) {
    head.set(c, off);
    off += c.byteLength;
  }

  // Reject HTML / XML / JSON error payloads masquerading as 200 OK
  if (head[0] === 0x3c /* '<' */ || head[0] === 0x7b /* '{' */) {
    try { await reader.cancel(); } catch {}
    return null;
  }

  if (expected === 'mp3') {
    const isId3 = head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33; // 'ID3'
    const isMpegSync = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    if (!isId3 && !isMpegSync) {
      try { await reader.cancel(); } catch {}
      return null;
    }
  }

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(head);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        if (value && value.byteLength > 0) controller.enqueue(value);
      } catch (err) {
        controller.error(err);
      }
    },
    async cancel() {
      try { await reader.cancel(); } catch {}
    },
  });
}

async function tryWorker(
  id: string,
  q: string,
  title: string,
  artist: string,
  signal: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; len: string | null } | null> {
  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  if (!base) {
    console.log('[download] MP3_WORKER_URL not set; using direct fallback');
    return null;
  }

  const workerCtl = new AbortController();
  const headerTimer = setTimeout(() => workerCtl.abort(), 24000);

  try {
    const u = new URL('/mp3', base.endsWith('/') ? base : base + '/');
    u.searchParams.set('id', id);
    u.searchParams.set('q', q);
    u.searchParams.set('tags', '0'); // client attaches ID3v2.3 + cover art cleanly
    if (title) u.searchParams.set('title', title);
    if (artist) u.searchParams.set('artist', artist);

    const headers: Record<string, string> = {};
    const sec = process.env.MP3_WORKER_SECRET?.trim();
    if (sec) headers['Authorization'] = `Bearer ${sec}`;

    console.log(`[download] Requesting worker ${u.origin}/mp3?id=${id}&q=${q}`);
    const r = await fetch(u.toString(), {
      headers,
      signal: AbortSignal.any([signal, workerCtl.signal]),
    });

    if (!r.ok || !r.body) {
      const errText = await r.text().catch(() => '');
      console.warn(`[download] Worker failed (${r.status}): ${errText.slice(0, 200)}`);
      clearTimeout(headerTimer);
      return null;
    }

    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json')) {
      console.warn(`[download] Worker returned unexpected content-type: ${ct}`);
      clearTimeout(headerTimer);
      return null;
    }

    const verified = await verifyAndWrapStream(r.body, 'mp3', 2048);
    clearTimeout(headerTimer);
    if (!verified) {
      console.warn('[download] Worker stream was empty or not valid MP3 audio');
      return null;
    }

    return { stream: verified, len: r.headers.get('content-length') };
  } catch (e) {
    clearTimeout(headerTimer);
    console.warn('[download] Worker unavailable, falling back:', (e as Error)?.message);
    return null;
  }
}

async function candidatesFromInnerTube(id: string): Promise<AudioCandidate[]> {
  const clients = [
    {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      osName: 'Android',
      osVersion: '12L',
      androidSdkVersion: 32,
      userAgent:
        'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    },
    {
      clientName: 'IOS',
      clientVersion: '19.45.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.1.0.22B83',
      userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
    },
    {
      clientName: 'ANDROID',
      clientVersion: '19.44.38',
      androidSdkVersion: 34,
      userAgent: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14) gzip',
    },
  ];

  const out: AudioCandidate[] = [];
  for (const c of clients.slice(0, 2)) {
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        signal: AbortSignal.timeout(4000),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': c.userAgent,
          'Accept-Language': 'en-US,en;q=0.9',
        },
        body: JSON.stringify({
          videoId: id,
          context: {
            client: {
              clientName: c.clientName,
              clientVersion: c.clientVersion,
              deviceMake: (c as any).deviceMake,
              deviceModel: (c as any).deviceModel,
              osName: (c as any).osName,
              osVersion: (c as any).osVersion,
              androidSdkVersion: (c as any).androidSdkVersion,
              hl: 'en',
              gl: 'US',
            },
          },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!r.ok) continue;
      const j: any = await r.json();
      const formats: any[] = j?.streamingData?.adaptiveFormats || [];
      for (const f of formats) {
        if (typeof f?.url === 'string' && typeof f?.mimeType === 'string' && f.mimeType.startsWith('audio/')) {
          out.push({
            url: f.url,
            mime: f.mimeType.split(';')[0].trim(),
            bitrate: Number(f.bitrate) || 128000,
            headers: { 'User-Agent': c.userAgent },
          });
        }
      }
      if (out.length) return out;
    } catch {}
  }
  return out;
}

const PIPED_MIRRORS = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.private.coffee',
];

async function candidatesFromPiped(id: string): Promise<AudioCandidate[]> {
  const results = await Promise.all(
    PIPED_MIRRORS.map(async (base) => {
      try {
        const r = await fetch(`${base}/streams/${id}`, {
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': UA_WEB, Accept: 'application/json' },
        });
        if (!r.ok) return [];
        const j: any = await r.json();
        const streams: any[] = Array.isArray(j?.audioStreams) ? j.audioStreams : [];
        return streams
          .filter((s) => typeof s?.url === 'string' && s.url.startsWith('http'))
          .map((s) => ({
            url: s.url as string,
            mime: String(s.mimeType || 'audio/mp4').split(';')[0].trim(),
            bitrate: Number(s.bitrate) || 128000,
            headers: { 'User-Agent': UA_WEB },
          }));
      } catch {
        return [];
      }
    }),
  );
  return results.flat();
}

const INVIDIOUS_MIRRORS = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be',
];

async function candidatesFromInvidious(id: string): Promise<AudioCandidate[]> {
  const results = await Promise.all(
    INVIDIOUS_MIRRORS.map(async (base) => {
      try {
        const r = await fetch(`${base}/api/v1/videos/${id}`, {
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': UA_WEB, Accept: 'application/json' },
        });
        if (!r.ok) return [];
        const j: any = await r.json();
        const formats: any[] = Array.isArray(j?.adaptiveFormats) ? j.adaptiveFormats : [];
        return formats
          .filter((f) => typeof f?.url === 'string' && typeof f?.type === 'string' && f.type.startsWith('audio/'))
          .map((f) => ({
            url: f.url.startsWith('/') ? `${base}${f.url}` : (f.url as string),
            mime: String(f.type).split(';')[0].trim(),
            bitrate: Number(f.bitrate) || 128000,
            headers: { 'User-Agent': UA_WEB },
          }));
      } catch {
        return [];
      }
    }),
  );
  return results.flat();
}

function pickBestCandidates(list: AudioCandidate[], targetKbps: number): AudioCandidate[] {
  const targetBps = targetKbps * 1000;
  return [...list].sort((a, b) => {
    const aMp4 = a.mime.includes('mp4') ? 0 : 1;
    const bMp4 = b.mime.includes('mp4') ? 0 : 1;
    if (aMp4 !== bMp4) return aMp4 - bMp4;
    return Math.abs(a.bitrate - targetBps) - Math.abs(b.bitrate - targetBps);
  });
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

  if (!VALID_ID.test(id)) {
    return json({ error: 'Invalid song ID' }, 400);
  }

  const baseName = safeName(title, artist, id);

  // 1. Primary path: External yt-dlp + ffmpeg worker (Render / Docker)
  const workerRes = await tryWorker(id, q, title, artist, req.signal);
  if (workerRes) {
    const outHeaders = new Headers({
      'Content-Type': 'audio/mpeg',
      'Content-Disposition': contentDisposition(`${baseName}.mp3`),
      'X-Audio-Format': 'mp3',
      'X-Download-Mode': 'worker',
      'Cache-Control': 'no-store',
    });
    if (workerRes.len) outHeaders.set('Content-Length', workerRes.len);
    return new Response(workerRes.stream, { status: 200, headers: outHeaders });
  }

  // 2. Fallback path: Resolve direct audio stream & proxy bytes to browser for client-side MP3 encoding
  const tryCandidates = async (list: AudioCandidate[], source = 'youtube') => {
    const ranked = pickBestCandidates(list, Number(q));
    for (const cand of ranked.slice(0, 6)) {
      const candCtl = new AbortController();
      const candTimer = setTimeout(() => candCtl.abort(), 12000);
      try {
        const r = await fetch(cand.url, {
          headers: cand.headers || { 'User-Agent': UA_WEB },
          signal: AbortSignal.any([req.signal, candCtl.signal]),
        });
        if (!r.ok || !r.body) {
          clearTimeout(candTimer);
          continue;
        }

        const mime = (r.headers.get('content-type')?.split(';')[0].trim() || cand.mime || 'audio/mp4').toLowerCase();
        if (!mime.startsWith('audio/') && mime !== 'application/octet-stream') {
          clearTimeout(candTimer);
          continue;
        }

        const isMp3 = mime === 'audio/mpeg' || mime === 'audio/mp3';
        const verified = await verifyAndWrapStream(r.body, isMp3 ? 'mp3' : 'raw', 2048);
        clearTimeout(candTimer);
        if (!verified) continue;

        const outHeaders = new Headers({
          'Content-Type': mime,
          'Content-Disposition': contentDisposition(`${baseName}.${isMp3 ? 'mp3' : 'audio'}`),
          'X-Audio-Format': isMp3 ? 'mp3' : 'raw',
          'X-Audio-Mime': mime,
          'X-Audio-Source': source,
          'X-Download-Mode': 'fallback',
          'Cache-Control': 'no-store',
        });
        const len = r.headers.get('content-length');
        if (len) outHeaders.set('Content-Length', len);
        return new Response(verified, { status: 200, headers: outHeaders });
      } catch {
        clearTimeout(candTimer);
      }
    }
    return null;
  };

  const ytCandidates = await candidatesFromInnerTube(id);
  const ytResp = ytCandidates.length ? await tryCandidates(ytCandidates, 'youtube-innertube') : null;
  if (ytResp) return ytResp;

  const [pipedCandidates, invCandidates] = await Promise.all([
    candidatesFromPiped(id),
    candidatesFromInvidious(id),
  ]);
  const mirrorResp = pipedCandidates.length
    ? await tryCandidates(pipedCandidates, 'piped')
    : invCandidates.length
    ? await tryCandidates(invCandidates, 'invidious')
    : null;
  if (mirrorResp) return mirrorResp;

  if (title) {
    const wide = await findWideAudioFallback(title, artist, Number(q));
    if (wide) {
      const wideResp = await tryCandidates(
        [{ url: wide.url, mime: wide.mime, bitrate: wide.bitrate, headers: { 'User-Agent': UA_WEB } }],
        wide.source,
      );
      if (wideResp) return wideResp;
    }
  }

  return json(
    {
      error:
        'Could not fetch playable audio for this song right now. Try another song or check MP3_WORKER_URL.',
    },
    502,
  );
}
