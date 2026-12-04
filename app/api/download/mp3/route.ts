import { getUserId, json, unauth } from '@/lib/auth';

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
  return raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || id;
}

function contentDisposition(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

async function tryWorker(
  id: string,
  q: string,
  title: string,
  artist: string,
  signal: AbortSignal,
): Promise<Response | null> {
  const base = process.env.MP3_WORKER_URL?.trim();
  if (!base) return null;
  try {
    const u = new URL('/mp3', base.endsWith('/') ? base : base + '/');
    u.searchParams.set('id', id);
    u.searchParams.set('q', q);
    if (title) u.searchParams.set('title', title);
    if (artist) u.searchParams.set('artist', artist);

    const headers: Record<string, string> = {};
    const sec = process.env.MP3_WORKER_SECRET?.trim();
    if (sec) headers['Authorization'] = `Bearer ${sec}`;

    const r = await fetch(u.toString(), {
      headers,
      signal: AbortSignal.any([signal, AbortSignal.timeout(55000)]),
    });
    if (!r.ok || !r.body) return null;
    return r;
  } catch (e) {
    console.warn('[download] Worker unavailable, falling back to direct audio proxy:', (e as Error)?.message);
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
  for (const c of clients) {
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        signal: AbortSignal.timeout(6500),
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
          signal: AbortSignal.timeout(5500),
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
          signal: AbortSignal.timeout(5500),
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
    // Prefer audio/mp4 (broadest Web Audio decode support in Safari/Chrome/iOS) then closest bitrate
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

  // 1. Primary path (Production/Vercel): External yt-dlp + ffmpeg worker
  const workerRes = await tryWorker(id, q, title, artist, req.signal);
  if (workerRes) {
    const outHeaders = new Headers({
      'Content-Type': 'audio/mpeg',
      'Content-Disposition': contentDisposition(`${baseName}.mp3`),
      'X-Audio-Format': 'mp3',
      'X-Download-Mode': 'worker',
      'Cache-Control': 'no-store',
    });
    const len = workerRes.headers.get('content-length');
    if (len) outHeaders.set('Content-Length', len);
    return new Response(workerRes.body, { status: 200, headers: outHeaders });
  }

  // 2. Fallback path: Resolve direct audio stream & proxy bytes to browser for client-side MP3 encoding
  let candidates = await candidatesFromInnerTube(id);
  if (!candidates.length) candidates = await candidatesFromPiped(id);
  if (!candidates.length) candidates = await candidatesFromInvidious(id);

  const ranked = pickBestCandidates(candidates, Number(q));
  for (const cand of ranked.slice(0, 6)) {
    try {
      const r = await fetch(cand.url, {
        headers: cand.headers || { 'User-Agent': UA_WEB },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(45000)]),
      });
      if (!r.ok || !r.body) continue;
      const mime = r.headers.get('content-type')?.split(';')[0].trim() || cand.mime || 'audio/mp4';
      const isMp3 = mime === 'audio/mpeg' || mime === 'audio/mp3';
      const outHeaders = new Headers({
        'Content-Type': mime,
        'Content-Disposition': contentDisposition(`${baseName}.${isMp3 ? 'mp3' : 'audio'}`),
        'X-Audio-Format': isMp3 ? 'mp3' : 'raw',
        'X-Audio-Mime': mime,
        'X-Download-Mode': 'fallback',
        'Cache-Control': 'no-store',
      });
      const len = r.headers.get('content-length');
      if (len) outHeaders.set('Content-Length', len);
      return new Response(r.body, { status: 200, headers: outHeaders });
    } catch {}
  }

  return json(
    {
      error:
        'Could not fetch audio for this song right now. Try another song, or configure MP3_WORKER_URL for reliable Vercel downloads.',
    },
    502,
  );
}
