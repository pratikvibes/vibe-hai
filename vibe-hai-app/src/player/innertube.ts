/**
 * Direct on-device YouTube InnerTube audio stream resolver.
 *
 * Runs directly on the user's Android device (using their own residential/mobile network IP,
 * with zero Vercel proxy, zero Render worker, and zero third-party converter scrapers) to
 * obtain direct Google CDN audio streams (AAC MP4 / Opus WebM) for native ExoPlayer playback.
 */

export type DirectAudioStream = {
  url: string;
  userAgent: string;
  mimeType: string;
  bitrate: number;
  durationSec: number;
  clientName: string;
  expiresAt: number;
};

type ClientProfile = {
  name: string;
  ua: string;
  client: Record<string, unknown>;
};

const CLIENTS: ClientProfile[] = [
  {
    name: 'ANDROID_VR',
    ua: 'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.61.48',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12L',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      hl: 'en',
    },
  },
  {
    name: 'IOS',
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    client: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
    },
  },
  {
    name: 'ANDROID_VR_LEGACY',
    ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12L',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      hl: 'en',
    },
  },
];

const PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
const VISITOR_URL = 'https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false';

let cachedVisitorData = '';
let visitorFetchedAt = 0;
let visitorInFlight: Promise<string> | null = null;

// Per-video resolved stream cache (valid ~2 hours; googlevideo URLs typically expire in ~6h)
const streamCache = new Map<string, DirectAudioStream>();

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 7000
): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getVisitorData(): Promise<string> {
  if (cachedVisitorData && Date.now() - visitorFetchedAt < 45 * 60_000) {
    return cachedVisitorData;
  }
  if (visitorInFlight) return visitorInFlight;
  visitorInFlight = (async () => {
    try {
      const c = CLIENTS[0];
      const res = await fetchWithTimeout(
        VISITOR_URL,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': c.ua,
          },
          body: JSON.stringify({ context: { client: c.client } }),
        },
        4500
      );
      const data = await res.json().catch(() => null);
      const vd = String(data?.responseContext?.visitorData || '').trim();
      if (vd) {
        cachedVisitorData = vd;
        visitorFetchedAt = Date.now();
      }
      return cachedVisitorData;
    } catch {
      return cachedVisitorData;
    } finally {
      visitorInFlight = null;
    }
  })();
  return visitorInFlight;
}

function parseExpiryMs(url: string): number {
  const m = /[?&]expire=(\d+)/.exec(url);
  if (m) {
    const expSec = Number(m[1]);
    if (Number.isFinite(expSec) && expSec > 0) {
      // Leave a 10-minute safety buffer before actual Google CDN expiry
      return expSec * 1000 - 10 * 60_000;
    }
  }
  return Date.now() + 2 * 60 * 60_000;
}

function pickBestAudioFormat(formats: any[]): any | null {
  const direct = formats.filter(
    (f) => f && typeof f.url === 'string' && f.url.length > 0 && String(f.mimeType || '').startsWith('audio/')
  );
  if (!direct.length) return null;

  // Prefer high-bitrate AAC MP4 (itag 140 = 128k AAC-LC, 100% hardware-decoded on all Android ExoPlayers)
  const mp4 = direct
    .filter((f) => String(f.mimeType).startsWith('audio/mp4'))
    .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  const bestMp4 = mp4.find((f) => f.itag === 140) || mp4[0];
  if (bestMp4 && (Number(bestMp4.bitrate) || 0) >= 96_000) return bestMp4;

  // Otherwise pick highest-bitrate audio (e.g. itag 251 Opus WebM or any available AAC)
  const allSorted = [...direct].sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  return allSorted[0] || bestMp4 || null;
}

async function tryClient(
  videoId: string,
  profile: ClientProfile,
  visitorData: string
): Promise<DirectAudioStream | null> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': profile.ua,
    };
    if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;

    const clientObj = visitorData ? { ...profile.client, visitorData } : profile.client;
    const res = await fetchWithTimeout(
      PLAYER_URL,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
          context: { client: clientObj },
        }),
      },
      7000
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data || data?.playabilityStatus?.status !== 'OK') return null;

    const adaptive = Array.isArray(data?.streamingData?.adaptiveFormats)
      ? data.streamingData.adaptiveFormats
      : [];
    const best = pickBestAudioFormat(adaptive);
    if (!best) return null;

    const durMs = Number(best.approxDurationMs || 0);
    const durDetail = Number(data?.videoDetails?.lengthSeconds || 0);
    const durationSec = durDetail > 0 ? durDetail : durMs > 0 ? Math.round(durMs / 1000) : 0;

    return {
      url: best.url,
      userAgent: profile.ua,
      mimeType: String(best.mimeType || 'audio/mp4'),
      bitrate: Number(best.bitrate) || 0,
      durationSec,
      clientName: profile.name,
      expiresAt: parseExpiryMs(best.url),
    };
  } catch {
    return null;
  }
}

export function invalidateDirectAudio(videoId: string): void {
  streamCache.delete(videoId);
}

/**
 * Resolve a direct, seekable Google CDN audio stream for a YouTube video ID right on the device.
 * Optionally skips a previously failed client name when retrying after an ExoPlayer error.
 */
export async function resolveDirectAudio(
  videoId: string,
  skipClient?: string
): Promise<DirectAudioStream | null> {
  if (!skipClient) {
    const hit = streamCache.get(videoId);
    if (hit && Date.now() < hit.expiresAt) return hit;
  } else {
    streamCache.delete(videoId);
  }

  const vd = await getVisitorData();
  for (const profile of CLIENTS) {
    if (skipClient && profile.name === skipClient) continue;
    const resolved = await tryClient(videoId, profile, vd);
    if (resolved) {
      streamCache.set(videoId, resolved);
      if (streamCache.size > 40) {
        const oldest = streamCache.keys().next().value;
        if (oldest) streamCache.delete(oldest);
      }
      return resolved;
    }
  }
  return null;
}
