export type ConverterSiteId = 'y2mate.gs' | 'mp3convert.org' | 'youtubemp3free.com';

export type ConverterMode = 'http' | 'remote-cdp' | 'remote-api' | 'playwright';

export interface ConverterResult {
  provider: ConverterSiteId;
  mode: ConverterMode;
  url: string;
  ext: 'mp3' | 'm4a' | 'webm' | 'audio';
  title?: string;
  durationSec?: number;
  headers?: Record<string, string>;
}

export interface ConverterAttempt {
  provider: ConverterSiteId;
  ok: boolean;
  mode: ConverterMode;
  needsRender?: boolean;
  reason?: string;
  ms: number;
  wave: number;
}

export interface ConverterHealthEntry {
  provider: ConverterSiteId;
  cooldownSec: number;
  strikes: number;
  lastReason: string | null;
  lastMode: ConverterMode | null;
  avgLatencyMs: number | null;
  attempts: number;
  successes: number;
}

export interface ResolvedConverterAudio {
  result: ConverterResult;
  buf: Buffer;
  mime: string;
}

export const CONVERTER_SITES: ConverterSiteId[] = [
  'y2mate.gs',
  'mp3convert.org',
  'youtubemp3free.com',
];

const UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
];

function pickUa(seed = 0): string {
  return UA_POOL[Math.abs(seed) % UA_POOL.length];
}

function browserNavHeaders(ua: string, referer?: string): Record<string, string> {
  return {
    'User-Agent': ua,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache',
    'Sec-CH-UA': '"Chromium";v="131", "Not_A Brand";v="24"',
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': ua.includes('Macintosh') ? '"macOS"' : ua.includes('Linux') ? '"Linux"' : '"Windows"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': referer ? 'cross-site' : 'none',
    'Upgrade-Insecure-Requests': '1',
    ...(referer ? { Referer: referer } : {}),
  };
}

function browserApiHeaders(ua: string, origin: string, referer: string, extra?: Record<string, string>): Record<string, string> {
  let crossSite = false;
  try {
    crossSite = new URL(origin).origin !== new URL(referer).origin;
  } catch {}
  return {
    'User-Agent': ua,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: origin,
    Referer: referer,
    'Sec-CH-UA': '"Chromium";v="131", "Not_A Brand";v="24"',
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': ua.includes('Macintosh') ? '"macOS"' : ua.includes('Linux') ? '"Linux"' : '"Windows"',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': crossSite ? 'cross-site' : 'same-origin',
    ...(extra || {}),
  };
}

/* ---------- Public URL Safety Validation ---------- */
function isPrivateIpOrHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (h === '::1' || h === '::' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (!h.includes('.') && !ipv4) return true;
  return false;
}

export function isSafePublicUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password) return false;
    return !isPrivateIpOrHost(u.hostname);
  } catch {
    return false;
  }
}

/* ---------- Health, Cooldowns & Caches ---------- */
type CoolState = { until: number; reason: string; strikes: number };
type StatState = {
  attempts: number;
  successes: number;
  totalMs: number;
  lastMode: ConverterMode | null;
  lastReason: string | null;
};

const siteCool = new Map<ConverterSiteId, CoolState>();
const siteStats = new Map<ConverterSiteId, StatState>();
const urlCache = new Map<string, { at: number; result: ConverterResult }>();
const URL_TTL_MS = 10 * 60_000;
const MAX_AUDIO_BYTES = 45 * 1024 * 1024;

function recordSiteStat(site: ConverterSiteId, ok: boolean, ms: number, mode: ConverterMode, reason?: string) {
  const prev = siteStats.get(site) || { attempts: 0, successes: 0, totalMs: 0, lastMode: null, lastReason: null };
  prev.attempts += 1;
  if (ok) prev.successes += 1;
  prev.totalMs += ms;
  prev.lastMode = mode;
  prev.lastReason = ok ? null : reason || 'failed';
  siteStats.set(site, prev);
}

function markSiteOk(site: ConverterSiteId, ms: number, mode: ConverterMode) {
  siteCool.delete(site);
  recordSiteStat(site, true, ms, mode);
}

function markSiteBad(site: ConverterSiteId, reason: string, ms: number, mode: ConverterMode) {
  const prev = siteCool.get(site);
  const recent = prev && prev.until > Date.now() - 120_000;
  const strikes = Math.min(6, (recent ? prev.strikes : 0) + 1);
  const coolMs =
    reason === 'rate_limited'
      ? Math.min(6 * 60_000, 35_000 * strikes)
      : reason === 'challenge_detected'
        ? Math.min(2 * 60_000, 15_000 * strikes)
        : Math.min(60_000, 8_000 * strikes);
  siteCool.set(site, { until: Date.now() + coolMs, reason, strikes });
  recordSiteStat(site, false, ms, mode, reason);
}

function isSiteCooling(site: ConverterSiteId): boolean {
  const c = siteCool.get(site);
  return !!c && c.until > Date.now();
}

export function getConverterHealth(): ConverterHealthEntry[] {
  const now = Date.now();
  return CONVERTER_SITES.map((provider) => {
    const c = siteCool.get(provider);
    const s = siteStats.get(provider);
    return {
      provider,
      cooldownSec: c ? Math.max(0, Math.round((c.until - now) / 1000)) : 0,
      strikes: c?.strikes || 0,
      lastReason: s?.lastReason ?? c?.reason ?? null,
      lastMode: s?.lastMode ?? null,
      avgLatencyMs: s && s.attempts > 0 ? Math.round(s.totalMs / s.attempts) : null,
      attempts: s?.attempts || 0,
      successes: s?.successes || 0,
    };
  });
}

export function invalidateConverterCache(id: string) {
  for (const k of Array.from(urlCache.keys())) {
    if (k.startsWith(`${id}|`)) urlCache.delete(k);
  }
}

function cacheGet(id: string, q: string): ConverterResult | null {
  const hit = urlCache.get(`${id}|${q}`) || urlCache.get(`${id}|*`);
  if (!hit) return null;
  if (Date.now() - hit.at > URL_TTL_MS) {
    urlCache.delete(`${id}|${q}`);
    return null;
  }
  return hit.result;
}

function cacheSet(id: string, q: string, result: ConverterResult) {
  if (urlCache.size > 300) {
    const oldest = urlCache.keys().next().value;
    if (oldest) urlCache.delete(oldest);
  }
  urlCache.set(`${id}|${q}`, { at: Date.now(), result });
}

export function isRemoteBrowserConfigured(): boolean {
  return !!(
    process.env.BROWSER_WS_ENDPOINT?.trim() ||
    process.env.REMOTE_BROWSER_URL?.trim()
  );
}

/* ---------- Utilities ---------- */
function abortAfter(ms: number, parent?: AbortSignal): AbortSignal {
  const t = AbortSignal.timeout(Math.max(400, ms));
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

function extractSetCookies(res: Response): string {
  try {
    const anyHeaders = res.headers as unknown as { getSetCookie?: () => string[] };
    const list = typeof anyHeaders.getSetCookie === 'function' ? anyHeaders.getSetCookie() : [];
    const fallback = !list.length ? res.headers.get('set-cookie') : null;
    const raw = list.length ? list : fallback ? [fallback] : [];
    return raw.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
  } catch {
    return '';
  }
}

function mergeCookies(a: string, b: string): string {
  const jar = new Map<string, string>();
  for (const part of `${a};${b}`.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) jar.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
  }
  return Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

function isBotChallengeText(status: number, text: string): boolean {
  const low = text.toLowerCase();
  if (status === 403 || status === 503) {
    if (
      low.includes('cf-browser-verification') ||
      low.includes('cf-turnstile') ||
      low.includes('just a moment') ||
      low.includes('challenge-platform') ||
      low.includes('attention required') ||
      low.includes('403 forbidden') ||
      low.includes('"error":10')
    ) {
      return true;
    }
  }
  return low.includes('cf-turnstile-container') || low.includes('challenges.cloudflare.com/turnstile');
}

function decodeXor(b64: string, key: string): string {
  const raw = Buffer.from(b64, 'base64').toString('binary');
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return out;
}

export function normalizeAudioMime(raw: string, ext?: string): string {
  const m = raw.toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'audio/mpeg';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'audio/mp4';
  if (m.includes('webm')) return 'audio/webm';
  if (m.includes('ogg') || m.includes('opus')) return 'audio/ogg';
  if (ext === 'm4a') return 'audio/mp4';
  if (ext === 'webm') return 'audio/webm';
  return 'audio/mpeg';
}

type SiteProbeOut = {
  result?: ConverterResult;
  reason: string;
  needsRender?: boolean;
  preFetchedAudio?: { buf: Buffer; mime: string };
};

/* ---------- Remote HTTP Proxy Fetch Helper ---------- */
async function fetchViaRemoteProxy(targetUrl: string, signal: AbortSignal): Promise<Response | null> {
  const proxyBase = process.env.REMOTE_BROWSER_URL?.trim();
  if (!proxyBase || !/^https?:\/\//i.test(proxyBase)) return null;
  if (proxyBase.includes('/function')) return null;

  try {
    const token = process.env.REMOTE_BROWSER_TOKEN?.trim() || '';
    const u = new URL(proxyBase);
    u.searchParams.set('url', targetUrl);
    if (token && !u.searchParams.has('token') && !u.searchParams.has('api_key')) {
      u.searchParams.set('token', token);
    }
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return await fetch(u.toString(), {
      headers,
      signal: abortAfter(16_000, signal),
    });
  } catch {
    return null;
  }
}

/* ---------- 1. y2mate.gs Smart HTTP Adapter ---------- */
async function scrapeY2MateHttp(id: string, signal: AbortSignal, uaSeed = 0): Promise<SiteProbeOut> {
  const ua = pickUa(uaSeed);
  const pageHeaders = browserNavHeaders(ua);

  const pageRes = await fetch('https://y2mate.gs/', {
    headers: pageHeaders,
    signal: abortAfter(6500, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return {
      reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`,
      needsRender: true,
    };
  }

  let cookie = extractSetCookies(pageRes);
  const keyMatch = html.match(/decrypt\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/);
  if (!keyMatch) {
    return { reason: 'token_not_found', needsRender: true };
  }
  const apiKey = decodeXor(keyMatch[1], keyMatch[2]);

  // Dynamically parse live API domain and internal worker endpoint from y2mate.js
  let endpointHost = 'etacloud.org';
  let internalEndpoint = 'https://fancy-sea-5d3d.holy-breeze-fec5.workers.dev/?m=i';
  const jsMatch = html.match(/<script[^>]+src=['"]([^'"]*y2mate\.js[^'"]*)['"]/i);
  if (jsMatch?.[1]) {
    try {
      const jsUrl = new URL(jsMatch[1], 'https://y2mate.gs/').toString();
      if (isSafePublicUrl(jsUrl) && new URL(jsUrl).hostname.endsWith('y2mate.gs')) {
        const jsRes = await fetch(jsUrl, {
          headers: { ...browserNavHeaders(ua, 'https://y2mate.gs/'), ...(cookie ? { Cookie: cookie } : {}) },
          signal: abortAfter(5000, signal),
        });
        cookie = mergeCookies(cookie, extractSetCookies(jsRes));
        const jsText = await jsRes.text();
        const epMatch = jsText.match(/endpoint\s*=\s*atob\(\s*["']([^"']+)["']\s*\)/);
        if (epMatch?.[1]) {
          const decoded = Buffer.from(epMatch[1], 'base64').toString('utf8').trim();
          if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(decoded)) endpointHost = decoded;
        }
        const intMatch = jsText.match(/internal\([^)]*\)[\s\S]{0,600}?atob\(\s*["']([^"']+)["']\s*\)/);
        if (intMatch?.[1]) {
          const decodedInt = Buffer.from(intMatch[1], 'base64').toString('utf8').trim();
          if (isSafePublicUrl(decodedInt)) internalEndpoint = decodedInt;
        }
      }
    } catch {}
  }

  const apiHeaders = browserApiHeaders(ua, 'https://y2mate.gs', 'https://y2mate.gs/');
  let downloadURL = '';
  let progressURL = '';
  let title = '';
  let geo = false;
  let lastStatus = 0;

  const authUrl = `https://eta.${endpointHost}/api/v1/auth?api_key=${encodeURIComponent(apiKey)}&_=${Date.now()}`;
  if (!isSafePublicUrl(authUrl)) {
    return { reason: 'unsafe_endpoint', needsRender: false };
  }

  const authRes = await fetch(authUrl, { headers: apiHeaders, signal: abortAfter(5500, signal) });
  lastStatus = authRes.status;
  if (authRes.ok) {
    const authJson = await authRes.json().catch(() => null);
    if (authJson?.key && !authJson?.error) {
      geo = !!authJson.geo;
      const initUrl = `https://eta.${endpointHost}/api/v1/init?_=${Date.now()}`;
      const initRes = await fetch(initUrl, {
        headers: { ...apiHeaders, Authorization: `Bearer ${authJson.key}` },
        signal: abortAfter(5500, signal),
      });
      const initJson = await initRes.json().catch(() => null);
      if (initRes.ok && initJson?.convertURL && isSafePublicUrl(initJson.convertURL)) {
        const baseConv = String(initJson.convertURL).split('&v=')[0];
        let convRes = await fetch(`${baseConv}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`, {
          headers: apiHeaders,
          signal: abortAfter(7000, signal),
        });
        let convJson = await convRes.json().catch(() => null);
        if (convRes.ok && convJson?.redirect === 1 && convJson?.redirectURL && isSafePublicUrl(convJson.redirectURL)) {
          const redBase = String(convJson.redirectURL).split('&v=')[0];
          convRes = await fetch(`${redBase}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`, {
            headers: apiHeaders,
            signal: abortAfter(7000, signal),
          });
          convJson = await convRes.json().catch(() => null);
        }
        if (convRes.ok && convJson && !convJson.error) {
          downloadURL = convJson.downloadURL || '';
          progressURL = convJson.progressURL || '';
          title = typeof convJson.title === 'string' ? convJson.title : '';
        }
      }
    }
  }

  // Fallback to built-in internal worker endpoint if primary auth/convert did not succeed
  if (!downloadURL && isSafePublicUrl(internalEndpoint)) {
    const intUrl = `${internalEndpoint}&k=${encodeURIComponent(apiKey)}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`;
    const intRes = await fetch(intUrl, { headers: apiHeaders, signal: abortAfter(6500, signal) });
    lastStatus = intRes.status || lastStatus;
    const intJson = await intRes.json().catch(() => null);
    if (intRes.ok && intJson && !intJson.error) {
      downloadURL = intJson.downloadURL || '';
      progressURL = intJson.progressURL || '';
      title = typeof intJson.title === 'string' ? intJson.title : '';
    }
  }

  if (!downloadURL) {
    return {
      reason: lastStatus === 429 ? 'rate_limited' : 'challenge_detected',
      needsRender: true,
    };
  }

  if (progressURL && isSafePublicUrl(progressURL) && !geo) {
    for (let i = 0; i < 8; i++) {
      if (signal.aborted) break;
      const pRes = await fetch(`${progressURL}&_=${Date.now()}`, {
        headers: apiHeaders,
        signal: abortAfter(4000, signal),
      }).catch(() => null);
      const pj = await pRes?.json().catch(() => null);
      if (pj?.title && !title) title = pj.title;
      if (pj?.error > 0) return { reason: `y2mate_err_${pj.error}`, needsRender: true };
      if ((pj?.progress ?? 0) >= 3) break;
      await sleep(1400, signal);
    }
  }

  const finalUrl = `${downloadURL}&v=${encodeURIComponent(id)}&f=mp3&r=y2mate.gs`;
  if (!isSafePublicUrl(finalUrl)) return { reason: 'unsafe_download_url' };
  return {
    reason: 'ok',
    result: {
      provider: 'y2mate.gs',
      mode: 'http',
      url: finalUrl,
      ext: 'mp3',
      title: title || undefined,
      headers: {
        Referer: 'https://y2mate.gs/',
        Origin: 'https://y2mate.gs',
        ...(cookie ? { Cookie: cookie } : {}),
      },
    },
  };
}

/* ---------- 2. mp3convert.org Smart HTTP Adapter ---------- */
async function scrapeMp3ConvertHttp(id: string, signal: AbortSignal, uaSeed = 0): Promise<SiteProbeOut> {
  const ua = pickUa(uaSeed);
  const pageRes = await fetch('https://mp3convert.org/', {
    headers: browserNavHeaders(ua),
    signal: abortAfter(6500, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return {
      reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`,
      needsRender: true,
    };
  }

  const cookie = extractSetCookies(pageRes);
  const hMatch = html.match(/\bvar\s+h\s*=\s*["']([a-f0-9]+)["']/i);
  const hToken = hMatch?.[1] || '';

  // Immediate Turnstile check: if site embeds Turnstile and doesn't allow tokenless POST, probe quickly then escalate
  const body = new URLSearchParams({ ytb: id, l: 'en', s: hToken });
  const apiRes = await fetch('https://mp3convert.org/api/res_prem.php', {
    method: 'POST',
    headers: {
      ...browserApiHeaders(ua, 'https://mp3convert.org', 'https://mp3convert.org/'),
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body.toString(),
    signal: abortAfter(6000, signal),
  });
  const resText = await apiRes.text();

  if (apiRes.ok) {
    const linkMatch =
      resText.match(/href=["'](https?:\/\/[^"']+(?:\.mp3|download|dl)[^"']*)["']/i) ||
      resText.match(/https?:\/\/[^\s"'<>]+\.mp3(?:\?[^\s"'<>]*)?/i);
    const rawLink = linkMatch?.[1] || linkMatch?.[0];
    if (rawLink) {
      const dlUrl = rawLink.replace(/&amp;/g, '&');
      if (isSafePublicUrl(dlUrl)) {
        return {
          reason: 'ok',
          result: {
            provider: 'mp3convert.org',
            mode: 'http',
            url: dlUrl,
            ext: 'mp3',
            headers: {
              Referer: 'https://mp3convert.org/',
              ...(cookie ? { Cookie: cookie } : {}),
            },
          },
        };
      }
    }
  }

  return {
    reason:
      apiRes.status === 429 || resText.toLowerCase().includes('too many requests')
        ? 'rate_limited'
        : 'challenge_detected',
    needsRender: true,
  };
}

/* ---------- 3. youtubemp3free.com Smart HTTP Adapter ---------- */
async function probeRangeAudioUrl(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ ok: boolean; mime?: string; length?: number }> {
  if (!isSafePublicUrl(url)) return { ok: false };
  try {
    const r = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { ...headers, Range: 'bytes=0-2047' },
      signal: abortAfter(4500, signal),
    });
    if (!r.ok && r.status !== 206) return { ok: false };
    if (r.url && !isSafePublicUrl(r.url)) return { ok: false };
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return { ok: false };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 256) return { ok: false };
    return { ok: true, mime: ct || 'audio/mpeg', length: buf.length };
  } catch {
    return { ok: false };
  }
}

async function scrapeYoutubeMp3FreeHttp(id: string, signal: AbortSignal, uaSeed = 0): Promise<SiteProbeOut> {
  const ua = pickUa(uaSeed);
  const basePage = await fetch('https://youtubemp3free.com/en/', {
    headers: browserNavHeaders(ua),
    signal: abortAfter(6000, signal),
  }).catch(() => null);

  let cookie = basePage ? extractSetCookies(basePage) : '';
  const discoveredHosts = new Set<string>(['youtubemp3free.com', 'sern.info']);

  if (basePage?.ok) {
    const baseHtml = await basePage.text().catch(() => '');
    const jsPath = baseHtml.match(/<script[^>]+src=["']([^"']*yt\.js[^"']*)["']/i)?.[1];
    if (jsPath) {
      try {
        const jsUrl = new URL(jsPath, 'https://youtubemp3free.com/en/').toString();
        if (isSafePublicUrl(jsUrl)) {
          const jsText = await (
            await fetch(jsUrl, { headers: browserNavHeaders(ua, 'https://youtubemp3free.com/en/'), signal: abortAfter(4500, signal) })
          ).text();
          for (const m of jsText.matchAll(/window\.location\s*=\s*["']https?:\/\/([^/"']+)\/["']/gi)) {
            if (m[1] && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(m[1])) discoveredHosts.add(m[1]);
          }
        }
      } catch {}
    }
  }

  const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const res = await fetch(`https://youtubemp3free.com/index.php?link=${encodeURIComponent(ytUrl)}`, {
    headers: {
      ...browserApiHeaders(ua, 'https://youtubemp3free.com', 'https://youtubemp3free.com/en/'),
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    signal: abortAfter(8500, signal),
  });

  cookie = mergeCookies(cookie, extractSetCookies(res));
  const text = await res.text();
  if (!res.ok) {
    return {
      reason: isBotChallengeText(res.status, text) ? 'challenge_detected' : `http_${res.status}`,
      needsRender: true,
    };
  }

  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    return { reason: 'challenge_detected', needsRender: true };
  }

  if (data?.status !== 'success') {
    return { reason: data?.message || 'converter_rejected', needsRender: true };
  }

  const title = typeof data?.info?.title === 'string' ? data.info.title : undefined;
  const candidates: string[] = [];

  if (typeof data.mp3 === 'string' && data.mp3.trim()) {
    const rel = data.mp3.trim().replace(/^\/+/, '');
    if (/^https?:\/\//i.test(rel)) {
      candidates.push(rel);
    } else {
      for (const host of discoveredHosts) {
        candidates.push(`https://${host}/${rel}`);
      }
    }
  }

  if (typeof data.slug === 'string' && data.slug.trim()) {
    const slugPath = data.slug.trim().replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    for (const host of discoveredHosts) {
      if (host === 'youtubemp3free.com') continue;
      const slugUrl = `https://${host}/${slugPath}`;
      if (!isSafePublicUrl(slugUrl)) continue;
      const pageRes = await fetch(slugUrl, {
        headers: {
          ...browserNavHeaders(ua, 'https://youtubemp3free.com/en/'),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        signal: abortAfter(5500, signal),
      }).catch(() => null);
      if (pageRes?.ok && !pageRes.url.endsWith('/youtu.be')) {
        const pageHtml = await pageRes.text().catch(() => '');
        const found = [
          ...pageHtml.matchAll(/href=["'](https?:\/\/[^"']+\.mp3(?:\?[^"']*)?)["']/gi),
          ...pageHtml.matchAll(/["'](https?:\/\/[^"']+\/mp3\/[^"']+)["']/gi),
        ].map((m) => m[1]);
        for (const u of found) {
          if (isSafePublicUrl(u)) candidates.push(u);
        }
      }
    }
  }

  const dlHeaders = {
    'User-Agent': ua,
    Referer: 'https://youtubemp3free.com/en/',
    ...(cookie ? { Cookie: cookie } : {}),
  };

  // Probe candidates (up to 2 passes with short backoff in case MP3 file is still flushing)
  for (let pass = 0; pass < 2; pass++) {
    if (pass > 0) await sleep(1500, signal);
    for (const url of candidates) {
      const probe = await probeRangeAudioUrl(url, dlHeaders, signal);
      if (probe.ok) {
        return {
          reason: 'ok',
          result: {
            provider: 'youtubemp3free.com',
            mode: 'http',
            url,
            ext: 'mp3',
            title,
            headers: dlHeaders,
          },
        };
      }
    }
  }

  return { reason: 'js_required', needsRender: true };
}

async function runSingleSiteHttp(
  site: ConverterSiteId,
  id: string,
  signal: AbortSignal,
  uaSeed = 0,
): Promise<SiteProbeOut> {
  try {
    if (site === 'y2mate.gs') return await scrapeY2MateHttp(id, signal, uaSeed);
    if (site === 'mp3convert.org') return await scrapeMp3ConvertHttp(id, signal, uaSeed);
    return await scrapeYoutubeMp3FreeHttp(id, signal, uaSeed);
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return {
      reason: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'network_error',
      needsRender: true,
    };
  }
}

/* ---------- Stealth Remote Browser (CDP / Browserless) ---------- */
const AD_BLOCK_HOSTS = [
  '9hito.com',
  'whos.amung.us',
  'doubleclick.net',
  'googlesyndication.com',
  'google-analytics.com',
  'googletagmanager.com',
  'connect.facebook.net',
  'platform.twitter.com',
  'platform.linkedin.com',
  'assets.pinterest.com',
  'popads.net',
  'propellerads.com',
  'adsterra.com',
  'exoclick.com',
];

async function prepareStealthContext(browser: any, uaSeed = 0) {
  const ua = pickUa(uaSeed);
  const context = await browser.newContext({
    userAgent: ua,
    acceptDownloads: true,
    viewport: { width: 1280 + (uaSeed % 3) * 40, height: 800 + (uaSeed % 2) * 32 },
    locale: 'en-US',
    timezoneId: 'America/New_York',
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    Object.defineProperty(navigator, 'plugins', {
      get: () => [{ name: 'Chrome PDF Plugin' }, { name: 'Chrome PDF Viewer' }, { name: 'Native Client' }],
    });
    const w = window as any;
    if (!w.chrome) w.chrome = {};
    if (!w.chrome.runtime) w.chrome.runtime = {};
    try {
      const origQuery = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = (p: any) =>
        p?.name === 'notifications' ? Promise.resolve({ state: Notification.permission } as any) : origQuery(p);
    } catch {}
    try {
      const getParam = WebGLRenderingContext.prototype.getParameter;
      WebGLRenderingContext.prototype.getParameter = function (param: number) {
        if (param === 37445) return 'Intel Inc.';
        if (param === 37446) return 'Intel Iris OpenGL Engine';
        return getParam.call(this, param);
      };
    } catch {}
  });
  context.on('page', (popup: any) => {
    popup.close().catch(() => {});
  });
  await context.route('**/*', (route: any) => {
    const req = route.request();
    const url = req.url();
    const type = req.resourceType();
    if (AD_BLOCK_HOSTS.some((h) => url.includes(h))) {
      return route.abort();
    }
    // Never block Cloudflare Turnstile scripts, iframes, images, or fonts
    const isCf = url.includes('cloudflare.com') || url.includes('turnstile') || url.includes('cloudflareinsights');
    if (!isCf && (type === 'media' || (type === 'image' && !url.includes('mp3convert')))) {
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  return { context, page, ua };
}

async function inPageFetchAudio(page: any, targetUrl: string): Promise<{ buf: Buffer; mime: string } | null> {
  if (!isSafePublicUrl(targetUrl)) return null;
  try {
    const res = await page.evaluate(async (u: string) => {
      try {
        const r = await fetch(u, { credentials: 'include' });
        if (!r.ok) return null;
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) return null;
        const ab = await r.arrayBuffer();
        if (ab.byteLength < 16000 || ab.byteLength > 34 * 1024 * 1024) return null;
        const bytes = new Uint8Array(ab);
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        return { b64: btoa(bin), mime: ct || 'audio/mpeg' };
      } catch {
        return null;
      }
    }, targetUrl);
    if (!res?.b64) return null;
    return { buf: Buffer.from(res.b64, 'base64'), mime: normalizeAudioMime(res.mime) };
  } catch {
    return null;
  }
}

async function contextCookiesHeader(context: any, targetUrl: string): Promise<string> {
  try {
    const cookies = await context.cookies([targetUrl]);
    return cookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
  } catch {
    return '';
  }
}

async function renderY2MateRemote(browser: any, id: string, signal: AbortSignal, uaSeed = 0): Promise<SiteProbeOut> {
  const { context, page } = await prepareStealthContext(browser, uaSeed);
  let capturedDownloadUrl = '';
  let capturedTitle = '';

  try {
    page.on('response', async (resp: any) => {
      try {
        const u = resp.url();
        if (u.includes('etacloud.org') || u.includes('workers.dev') || u.includes('convert')) {
          const j = await resp.json().catch(() => null);
          if (j?.title && !capturedTitle) capturedTitle = j.title;
          if (j?.downloadURL && !capturedDownloadUrl) capturedDownloadUrl = j.downloadURL;
        }
      } catch {}
    });

    // Hash auto-trigger (#VIDEO_ID/mp3) natively handled by y2mate.js
    await page.goto(`https://y2mate.gs/#${id}/mp3`, { waitUntil: 'domcontentloaded', timeout: 14_000 });
    await sleep(900, signal);

    // Ensure manual trigger if hash didn't start conversion
    const inProgress = await page.locator('.form__input--progress').isVisible().catch(() => false);
    if (!inProgress) {
      await page.fill('#link', `https://www.youtube.com/watch?v=${id}`, { timeout: 4000 }).catch(() => {});
      await page.locator('.form__formats button:has-text("MP3")').click({ timeout: 3000 }).catch(() => {});
      await page.click('form button[type="submit"]', { timeout: 4000 }).catch(() => {});
    }

    const dlBtn = page.locator('.form__actions--download button.download:not([disabled])');
    await dlBtn.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});

    if (await dlBtn.isVisible().catch(() => false)) {
      const dlPromise = page.waitForEvent('download', { timeout: 14_000 }).catch(() => null);
      await dlBtn.click({ timeout: 4000 }).catch(() => {});
      const dl = await dlPromise;
      if (dl) {
        const stream = await dl.createReadStream().catch(() => null);
        if (stream) {
          const chunks: Buffer[] = [];
          for await (const c of stream) chunks.push(Buffer.from(c));
          const buf = Buffer.concat(chunks);
          if (buf.length >= 16_000) {
            return {
              reason: 'ok',
              preFetchedAudio: { buf, mime: 'audio/mpeg' },
              result: {
                provider: 'y2mate.gs',
                mode: 'remote-cdp',
                url: dl.url(),
                ext: 'mp3',
                title: capturedTitle || undefined,
              },
            };
          }
        }
      }
    }

    if (capturedDownloadUrl && isSafePublicUrl(capturedDownloadUrl)) {
      const fullUrl = `${capturedDownloadUrl}&v=${encodeURIComponent(id)}&f=mp3&r=y2mate.gs`;
      const cookie = await contextCookiesHeader(context, fullUrl);
      const inPage = await inPageFetchAudio(page, fullUrl);
      return {
        reason: 'ok',
        ...(inPage ? { preFetchedAudio: inPage } : {}),
        result: {
          provider: 'y2mate.gs',
          mode: 'remote-cdp',
          url: fullUrl,
          ext: 'mp3',
          title: capturedTitle || undefined,
          headers: { Referer: 'https://y2mate.gs/', Origin: 'https://y2mate.gs', ...(cookie ? { Cookie: cookie } : {}) },
        },
      };
    }

    return { reason: 'y2mate_render_no_link', needsRender: true };
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return { reason: err?.message?.slice(0, 80) || 'y2mate_render_error', needsRender: true };
  } finally {
    await context.close().catch(() => {});
  }
}

async function renderMp3ConvertRemote(browser: any, id: string, signal: AbortSignal, uaSeed = 0): Promise<SiteProbeOut> {
  const { context, page } = await prepareStealthContext(browser, uaSeed);
  let interceptedUrl = '';

  try {
    page.on('response', async (resp: any) => {
      try {
        const u = resp.url();
        const ct = (resp.headers()['content-type'] || '').toLowerCase();
        if (ct.includes('audio/mpeg') || u.endsWith('.mp3')) {
          if (isSafePublicUrl(u) && !interceptedUrl) interceptedUrl = u;
        } else if (u.includes('/api/res_prem.php')) {
          const txt = await resp.text().catch(() => '');
          const m = txt.match(/href=["'](https?:\/\/[^"']+(?:\.mp3|download|dl)[^"']*)["']/i);
          if (m?.[1] && isSafePublicUrl(m[1])) interceptedUrl = m[1].replace(/&amp;/g, '&');
        }
      } catch {}
    });

    await page.goto('https://mp3convert.org/', { waitUntil: 'domcontentloaded', timeout: 14_000 });
    await page.fill('#input', `https://www.youtube.com/watch?v=${id}`, { timeout: 5000 });
    await page.click('#submit', { timeout: 5000 });

    // Wait for Turnstile container & attempt gentle interaction if Cloudflare pauses for click
    const tsContainer = page.locator('#cf-turnstile-container');
    await tsContainer.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    if (await tsContainer.isVisible().catch(() => false)) {
      await sleep(2200, signal);
      const tokenVal = await page
        .locator('[name="cf-turnstile-response"]')
        .inputValue()
        .catch(() => '');
      if (!tokenVal) {
        const box = await tsContainer.boundingBox().catch(() => null);
        if (box) {
          await page.mouse.move(box.x + 28, box.y + box.height / 2, { steps: 8 }).catch(() => {});
          await page.mouse.click(box.x + 28, box.y + box.height / 2).catch(() => {});
        }
      }
    }

    const linkLoc = page.locator('#result a[href*="http"]').first();
    await linkLoc.waitFor({ state: 'visible', timeout: 18_000 }).catch(() => {});

    const href = (await linkLoc.getAttribute('href').catch(() => '')) || interceptedUrl;
    if (href && isSafePublicUrl(href)) {
      const cookie = await contextCookiesHeader(context, href);
      const inPage = await inPageFetchAudio(page, href);
      return {
        reason: 'ok',
        ...(inPage ? { preFetchedAudio: inPage } : {}),
        result: {
          provider: 'mp3convert.org',
          mode: 'remote-cdp',
          url: href,
          ext: 'mp3',
          headers: { Referer: 'https://mp3convert.org/', ...(cookie ? { Cookie: cookie } : {}) },
        },
      };
    }

    return { reason: 'mp3convert_render_no_link', needsRender: true };
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return { reason: err?.message?.slice(0, 80) || 'mp3convert_render_error', needsRender: true };
  } finally {
    await context.close().catch(() => {});
  }
}

async function renderYoutubeMp3FreeRemote(browser: any, id: string, signal: AbortSignal, uaSeed = 0): Promise<SiteProbeOut> {
  const { context, page } = await prepareStealthContext(browser, uaSeed);
  let jsonMp3 = '';
  let jsonTitle = '';

  try {
    page.on('response', async (resp: any) => {
      try {
        if (resp.url().includes('/index.php?link=')) {
          const j = await resp.json().catch(() => null);
          if (j?.mp3) jsonMp3 = j.mp3;
          if (j?.info?.title) jsonTitle = j.info.title;
        }
      } catch {}
    });

    await page.goto('https://youtubemp3free.com/en/', { waitUntil: 'domcontentloaded', timeout: 14_000 });
    await page.fill('#link', `https://www.youtube.com/watch?v=${id}`, { timeout: 5000 });

    const dlPromise = page.waitForEvent('download', { timeout: 18_000 }).catch(() => null);
    await page.click('#btn-convert', { timeout: 5000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});

    const anchor = page.locator('a[href*=".mp3"], a[download]').first();
    await anchor.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});

    const href = await anchor.getAttribute('href').catch(() => '');
    if (href) {
      const abs = new URL(href, page.url()).toString();
      if (isSafePublicUrl(abs)) {
        const cookie = await contextCookiesHeader(context, abs);
        const inPage = await inPageFetchAudio(page, abs);
        return {
          reason: 'ok',
          ...(inPage ? { preFetchedAudio: inPage } : {}),
          result: {
            provider: 'youtubemp3free.com',
            mode: 'remote-cdp',
            url: abs,
            ext: 'mp3',
            title: jsonTitle || undefined,
            headers: { Referer: page.url(), ...(cookie ? { Cookie: cookie } : {}) },
          },
        };
      }
    }

    const dl = await dlPromise;
    if (dl) {
      const stream = await dl.createReadStream().catch(() => null);
      if (stream) {
        const chunks: Buffer[] = [];
        for await (const c of stream) chunks.push(Buffer.from(c));
        const buf = Buffer.concat(chunks);
        if (buf.length >= 16_000) {
          return {
            reason: 'ok',
            preFetchedAudio: { buf, mime: 'audio/mpeg' },
            result: {
              provider: 'youtubemp3free.com',
              mode: 'remote-cdp',
              url: dl.url(),
              ext: 'mp3',
              title: jsonTitle || undefined,
            },
          };
        }
      }
    }

    if (jsonMp3) {
      const origin = new URL(page.url()).origin;
      const abs = `${origin}/${jsonMp3.replace(/^\/+/, '')}`;
      if (isSafePublicUrl(abs)) {
        const cookie = await contextCookiesHeader(context, abs);
        return {
          reason: 'ok',
          result: {
            provider: 'youtubemp3free.com',
            mode: 'remote-cdp',
            url: abs,
            ext: 'mp3',
            title: jsonTitle || undefined,
            headers: { Referer: page.url(), ...(cookie ? { Cookie: cookie } : {}) },
          },
        };
      }
    }

    return { reason: 'ytmp3free_render_no_link', needsRender: true };
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return { reason: err?.message?.slice(0, 80) || 'ytmp3free_render_error', needsRender: true };
  } finally {
    await context.close().catch(() => {});
  }
}

async function connectRemoteCdpBrowser(): Promise<any | null> {
  const ws = process.env.BROWSER_WS_ENDPOINT?.trim();
  if (!ws) return null;
  try {
    const pwCore = await import('playwright-core');
    const chromium = pwCore.chromium || (pwCore as any).default?.chromium;
    if (!chromium) return null;
    return await chromium.connectOverCDP(ws, { timeout: 10_000 });
  } catch (err: any) {
    console.warn('[converters] Remote CDP connection failed:', err?.message || err);
    return null;
  }
}

async function runRemoteBrowserlessFunction(
  site: ConverterSiteId,
  id: string,
  signal: AbortSignal,
): Promise<SiteProbeOut> {
  const fnUrl = process.env.REMOTE_BROWSER_URL?.trim();
  if (!fnUrl || !fnUrl.includes('/function')) {
    // Fallback: if generic URL-proxy REMOTE_BROWSER_URL is set, try proxying y2mate.gs or youtubemp3free
    if (fnUrl && site === 'youtubemp3free.com') {
      const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
      const pr = await fetchViaRemoteProxy(
        `https://youtubemp3free.com/index.php?link=${encodeURIComponent(ytUrl)}`,
        signal,
      );
      if (pr?.ok) {
        const j = await pr.json().catch(() => null);
        if (j?.mp3) {
          const abs = `https://youtubemp3free.com/${String(j.mp3).replace(/^\/+/, '')}`;
          if (isSafePublicUrl(abs)) {
            return {
              reason: 'ok',
              result: { provider: site, mode: 'remote-api', url: abs, ext: 'mp3', title: j?.info?.title },
            };
          }
        }
      }
    }
    return { reason: 'remote_api_unconfigured', needsRender: false };
  }

  const token = process.env.REMOTE_BROWSER_TOKEN?.trim() || '';
  const targetEndpoint = new URL(fnUrl);
  if (token && !targetEndpoint.searchParams.has('token')) {
    targetEndpoint.searchParams.set('token', token);
  }

  const code = `
    export default async function ({ page, context }) {
      const id = ${JSON.stringify(id)};
      const site = ${JSON.stringify(site)};
      await page.setUserAgent(${JSON.stringify(pickUa(0))});
      let foundUrl = '';
      let foundTitle = '';
      page.on('response', async (resp) => {
        try {
          const u = resp.url();
          if (u.includes('etacloud.org') || u.includes('workers.dev') || u.includes('/api/res_prem.php') || u.includes('/index.php?link=')) {
            const txt = await resp.text().catch(() => '');
            if (txt.includes('downloadURL')) {
              const j = JSON.parse(txt);
              if (j.downloadURL) foundUrl = j.downloadURL + '&v=' + encodeURIComponent(id) + '&f=mp3&r=y2mate.gs';
              if (j.title) foundTitle = j.title;
            } else if (txt.includes('.mp3')) {
              const m = txt.match(/https?:\\/\\/[^"'<>\\s]+\\.mp3(?:\\?[^"'<>\\s]*)?/i);
              if (m) foundUrl = m[0];
            }
          }
        } catch {}
      });
      if (site === 'y2mate.gs') {
        await page.goto('https://y2mate.gs/#' + id + '/mp3', { waitUntil: 'domcontentloaded', timeout: 14000 });
        await page.waitForSelector('.form__actions--download button.download:not([disabled])', { timeout: 18000 }).catch(() => {});
      } else if (site === 'mp3convert.org') {
        await page.goto('https://mp3convert.org/', { waitUntil: 'domcontentloaded', timeout: 14000 });
        await page.type('#input', 'https://www.youtube.com/watch?v=' + id);
        await page.click('#submit');
        await page.waitForSelector('#result a[href*="http"]', { timeout: 20000 }).catch(() => {});
        if (!foundUrl) {
          foundUrl = await page.$eval('#result a[href*="http"]', el => el.href).catch(() => '');
        }
      } else {
        await page.goto('https://youtubemp3free.com/en/', { waitUntil: 'domcontentloaded', timeout: 14000 });
        await page.type('#link', 'https://www.youtube.com/watch?v=' + id);
        await page.click('#btn-convert');
        await page.waitForSelector('a[href*=".mp3"], a[download]', { timeout: 18000 }).catch(() => {});
        if (!foundUrl) {
          foundUrl = await page.$eval('a[href*=".mp3"], a[download]', el => el.href).catch(() => '');
        }
      }
      return { data: { url: foundUrl, title: foundTitle }, type: 'application/json' };
    }
  `;

  try {
    const r = await fetch(targetEndpoint.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ code }),
      signal: abortAfter(24_000, signal),
    });
    if (!r.ok) return { reason: `remote_api_http_${r.status}`, needsRender: true };
    const j = await r.json().catch(() => null);
    const url = String(j?.url || '').trim();
    if (!url || !isSafePublicUrl(url)) return { reason: 'remote_api_no_link', needsRender: true };
    return {
      reason: 'ok',
      result: {
        provider: site,
        mode: 'remote-api',
        url,
        ext: 'mp3',
        title: typeof j?.title === 'string' && j.title ? j.title : undefined,
      },
    };
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return { reason: err?.message?.slice(0, 80) || 'remote_api_error', needsRender: true };
  }
}

/* ---------- CDN Verification & Buffer Download ---------- */
export async function fetchConverterAudioStream(
  res: ConverterResult,
  signal: AbortSignal,
): Promise<Response | null> {
  if (!isSafePublicUrl(res.url)) return null;
  let host = '';
  try {
    host = new URL(res.url).host;
  } catch {
    return null;
  }

  const ua = pickUa(0);
  const profiles: Record<string, string>[] = [
    {
      'User-Agent': ua,
      Accept: '*/*',
      Referer: `https://${host}/`,
      ...(res.headers || {}),
    },
    {
      'User-Agent': ua,
      Accept: '*/*',
    },
  ];

  for (let i = 0; i < profiles.length; i++) {
    try {
      const cdn = await fetch(res.url, {
        redirect: 'follow',
        headers: profiles[i],
        signal: abortAfter(18_000, signal),
      });
      if (!cdn.ok || !cdn.body) continue;
      if (cdn.url && !isSafePublicUrl(cdn.url)) return null;
      const ct = (cdn.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) continue;
      const len = Number(cdn.headers.get('content-length') || 0);
      if (len > 0 && len < 16_000) continue;
      return cdn;
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal.aborted) throw err;
    }
  }
  return null;
}

export async function readValidatedAudioStream(stream: Response, maxBytes = MAX_AUDIO_BYTES): Promise<{ buf: Buffer; mime: string } | null> {
  const ct = (stream.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) return null;
  const buf = Buffer.from(await stream.arrayBuffer());
  if (buf.length < 16_000 || buf.length > maxBytes) return null;
  const headText = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (headText.startsWith('<!doctype') || headText.startsWith('<html')) return null;
  return { buf, mime: normalizeAudioMime(ct) };
}

/* ---------- 45-Second Multi-Retry Parallel Race ---------- */
export interface ParallelRaceOutcome {
  winner?: { result: ConverterResult; stream?: Response; audio?: { buf: Buffer; mime: string } };
  attempts: ConverterAttempt[];
  needsRender: boolean;
}

async function runHttpWave(
  id: string,
  q: string,
  candidates: ConverterSiteId[],
  wave: number,
  budgetMs: number,
  signal: AbortSignal,
  attempts: ConverterAttempt[],
): Promise<{ winner?: ParallelRaceOutcome['winner']; needsRender: boolean }> {
  const racerCtls = new Map<ConverterSiteId, AbortController>();
  for (const s of candidates) racerCtls.set(s, new AbortController());

  const onParentAbort = () => {
    for (const ctl of racerCtls.values()) ctl.abort();
  };
  signal.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => {
    for (const ctl of racerCtls.values()) ctl.abort();
  }, budgetMs);

  let needsRender = false;
  try {
    const winner = await Promise.any(
      candidates.map(async (site) => {
        const ctl = racerCtls.get(site)!;
        const t0 = Date.now();
        const out = await runSingleSiteHttp(site, id, ctl.signal, wave - 1);
        const ms = Date.now() - t0;

        if (!out.result) {
          if (out.needsRender) needsRender = true;
          markSiteBad(site, out.reason, ms, 'http');
          attempts.push({ provider: site, ok: false, mode: 'http', needsRender: out.needsRender, reason: out.reason, ms, wave });
          throw new Error(out.reason);
        }

        const stream = await fetchConverterAudioStream(out.result, ctl.signal);
        if (!stream) {
          needsRender = true;
          markSiteBad(site, 'cdn_stream_invalid', ms, 'http');
          attempts.push({ provider: site, ok: false, mode: 'http', needsRender: true, reason: 'cdn_stream_invalid', ms, wave });
          throw new Error('cdn_stream_invalid');
        }

        markSiteOk(site, ms, 'http');
        cacheSet(id, q, out.result);
        attempts.push({ provider: site, ok: true, mode: 'http', ms, wave });
        for (const [otherSite, otherCtl] of racerCtls.entries()) {
          if (otherSite !== site) otherCtl.abort();
        }
        return { result: out.result, stream };
      }),
    );
    return { winner, needsRender: false };
  } catch {
    return { needsRender };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onParentAbort);
  }
}

async function runRemoteRenderWave(
  id: string,
  q: string,
  candidates: ConverterSiteId[],
  wave: number,
  budgetMs: number,
  signal: AbortSignal,
  attempts: ConverterAttempt[],
): Promise<ParallelRaceOutcome['winner'] | null> {
  const cdpBrowser = await connectRemoteCdpBrowser();
  const hasFnApi = !!process.env.REMOTE_BROWSER_URL?.trim();
  if (!cdpBrowser && !hasFnApi) return null;

  const racerCtls = new Map<ConverterSiteId, AbortController>();
  for (const s of candidates) racerCtls.set(s, new AbortController());
  const onParentAbort = () => {
    for (const ctl of racerCtls.values()) ctl.abort();
  };
  signal.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => {
    for (const ctl of racerCtls.values()) ctl.abort();
  }, budgetMs);

  const mode: ConverterMode = cdpBrowser ? 'remote-cdp' : 'remote-api';

  try {
    return await Promise.any(
      candidates.map(async (site) => {
        const ctl = racerCtls.get(site)!;
        const t0 = Date.now();
        const out = cdpBrowser
          ? site === 'y2mate.gs'
            ? await renderY2MateRemote(cdpBrowser, id, ctl.signal, wave - 1)
            : site === 'mp3convert.org'
              ? await renderMp3ConvertRemote(cdpBrowser, id, ctl.signal, wave - 1)
              : await renderYoutubeMp3FreeRemote(cdpBrowser, id, ctl.signal, wave - 1)
          : await runRemoteBrowserlessFunction(site, id, ctl.signal);
        const ms = Date.now() - t0;

        if (!out.result) {
          markSiteBad(site, out.reason, ms, mode);
          attempts.push({ provider: site, ok: false, mode, needsRender: true, reason: out.reason, ms, wave });
          throw new Error(out.reason);
        }

        if (out.preFetchedAudio) {
          markSiteOk(site, ms, mode);
          cacheSet(id, q, out.result);
          attempts.push({ provider: site, ok: true, mode, ms, wave });
          for (const [otherSite, otherCtl] of racerCtls.entries()) {
            if (otherSite !== site) otherCtl.abort();
          }
          return { result: out.result, audio: out.preFetchedAudio };
        }

        const stream = await fetchConverterAudioStream(out.result, ctl.signal);
        if (!stream) {
          markSiteBad(site, 'cdn_stream_invalid', ms, mode);
          attempts.push({ provider: site, ok: false, mode, needsRender: true, reason: 'cdn_stream_invalid', ms, wave });
          throw new Error('cdn_stream_invalid');
        }

        markSiteOk(site, ms, mode);
        cacheSet(id, q, out.result);
        attempts.push({ provider: site, ok: true, mode, ms, wave });
        for (const [otherSite, otherCtl] of racerCtls.entries()) {
          if (otherSite !== site) otherCtl.abort();
        }
        return { result: out.result, stream };
      }),
    );
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onParentAbort);
    await cdpBrowser?.close?.().catch(() => {});
  }
}

/**
 * Races y2mate.gs, mp3convert.org, and youtubemp3free.com across HTTP + Remote Browser
 * waves with targeted multi-retry within the configured budget (default 45s).
 */
export async function raceConverterSites(
  id: string,
  q: string,
  signal?: AbortSignal,
  budgetMs = 45_000,
): Promise<ParallelRaceOutcome> {
  const attempts: ConverterAttempt[] = [];
  const startedAt = Date.now();
  const rootSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]) : AbortSignal.timeout(budgetMs);
  const remaining = () => Math.max(0, budgetMs - (Date.now() - startedAt));

  // 0) Instant URL cache hit
  const cached = cacheGet(id, q);
  if (cached) {
    const stream = await fetchConverterAudioStream(cached, rootSignal).catch(() => null);
    if (stream) {
      attempts.push({ provider: cached.provider, ok: true, mode: cached.mode, reason: 'cache', ms: 0, wave: 0 });
      return { winner: { result: cached, stream }, attempts, needsRender: false };
    }
    invalidateConverterCache(id);
  }

  const active = CONVERTER_SITES.filter((s) => !isSiteCooling(s));
  const initialCandidates = active.length > 0 ? active : CONVERTER_SITES;

  // Wave 1: Smart Parallel HTTP Race (0–10s)
  const w1Budget = Math.min(10_500, remaining());
  if (w1Budget >= 1500 && !rootSignal.aborted) {
    const w1 = await runHttpWave(id, q, initialCandidates, 1, w1Budget, rootSignal, attempts);
    if (w1.winner) {
      return { winner: w1.winner, attempts, needsRender: false };
    }
  }

  // Wave 2: Stealth Remote Browser Race (if configured via BROWSER_WS_ENDPOINT / REMOTE_BROWSER_URL)
  if (isRemoteBrowserConfigured() && remaining() >= 5000 && !rootSignal.aborted) {
    const w2Winner = await runRemoteRenderWave(
      id,
      q,
      CONVERTER_SITES,
      2,
      Math.min(24_000, remaining()),
      rootSignal,
      attempts,
    );
    if (w2Winner) {
      return { winner: w2Winner, attempts, needsRender: false };
    }
  }

  // Wave 3: Targeted Multi-Retry within remaining budget (only if >= 4s remains and not rate-limited everywhere)
  const retrySites = CONVERTER_SITES.filter((s) => {
    const last = [...attempts].reverse().find((a) => a.provider === s);
    return !last || last.reason !== 'rate_limited';
  });

  if (retrySites.length > 0 && remaining() >= 4500 && !rootSignal.aborted) {
    await sleep(600, rootSignal).catch(() => {});
    if (isRemoteBrowserConfigured() && remaining() >= 6000) {
      const w3Remote = await runRemoteRenderWave(id, q, retrySites, 3, remaining() - 500, rootSignal, attempts);
      if (w3Remote) {
        return { winner: w3Remote, attempts, needsRender: false };
      }
    } else if (remaining() >= 3500) {
      const w3Http = await runHttpWave(id, q, retrySites, 3, remaining() - 300, rootSignal, attempts);
      if (w3Http.winner) {
        return { winner: w3Http.winner, attempts, needsRender: false };
      }
    }
  }

  return { attempts, needsRender: attempts.some((a) => a.needsRender) };
}

/**
 * Resolves a validated in-memory audio Buffer (used by /api/stream/audio for range playback).
 */
export async function resolveConverterAudioBuffer(
  id: string,
  q: string,
  signal?: AbortSignal,
  budgetMs = 45_000,
): Promise<ResolvedConverterAudio | null> {
  const outcome = await raceConverterSites(id, q, signal, budgetMs);
  if (!outcome.winner) return null;
  if (outcome.winner.audio) {
    return {
      result: outcome.winner.result,
      buf: outcome.winner.audio.buf,
      mime: outcome.winner.audio.mime,
    };
  }
  if (!outcome.winner.stream) return null;
  const validated = await readValidatedAudioStream(outcome.winner.stream);
  if (!validated) {
    invalidateConverterCache(id);
    return null;
  }
  return {
    result: outcome.winner.result,
    buf: validated.buf,
    mime: validated.mime,
  };
}
