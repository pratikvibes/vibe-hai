export type ConverterSiteId = 'y2mate.gs' | 'mp3convert.org' | 'youtubemp3free.com';

export interface ConverterResult {
  provider: ConverterSiteId;
  mode: 'http' | 'playwright';
  url: string;
  ext: 'mp3' | 'm4a' | 'webm' | 'audio';
  title?: string;
  durationSec?: number;
  headers?: Record<string, string>;
}

export interface ConverterAttempt {
  provider: ConverterSiteId;
  ok: boolean;
  mode: 'http' | 'playwright';
  needsPlaywright?: boolean;
  reason?: string;
  ms: number;
}

export interface ConverterHealthEntry {
  provider: ConverterSiteId;
  cooldownSec: number;
  strikes: number;
  lastReason: string | null;
  lastMode: 'http' | 'playwright' | null;
  avgLatencyMs: number | null;
  attempts: number;
  successes: number;
}

export const CONVERTER_SITES: ConverterSiteId[] = [
  'y2mate.gs',
  'mp3convert.org',
  'youtubemp3free.com',
];

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* ---------- SSRF / URL validation ---------- */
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

/* ---------- Health, Cooldown & Result Cache ---------- */
type CoolState = { until: number; reason: string; strikes: number };
type StatState = { attempts: number; successes: number; totalMs: number; lastMode: 'http' | 'playwright' | null; lastReason: string | null };

const siteCool = new Map<ConverterSiteId, CoolState>();
const siteStats = new Map<ConverterSiteId, StatState>();
const resultCache = new Map<string, { at: number; result: ConverterResult }>();
const RESULT_TTL_MS = 10 * 60_000;

function recordSiteStat(site: ConverterSiteId, ok: boolean, ms: number, mode: 'http' | 'playwright', reason?: string) {
  const prev = siteStats.get(site) || { attempts: 0, successes: 0, totalMs: 0, lastMode: null, lastReason: null };
  prev.attempts += 1;
  if (ok) prev.successes += 1;
  prev.totalMs += ms;
  prev.lastMode = mode;
  prev.lastReason = ok ? null : reason || 'failed';
  siteStats.set(site, prev);
}

function markSiteOk(site: ConverterSiteId, ms: number, mode: 'http' | 'playwright') {
  siteCool.delete(site);
  recordSiteStat(site, true, ms, mode);
}

function markSiteBad(site: ConverterSiteId, reason: string, ms: number, mode: 'http' | 'playwright') {
  const prev = siteCool.get(site);
  const recent = prev && prev.until > Date.now() - 120_000;
  const strikes = Math.min(6, (recent ? prev.strikes : 0) + 1);
  const coolMs =
    reason === 'rate_limited'
      ? Math.min(8 * 60_000, 45_000 * strikes)
      : reason === 'challenge_detected'
        ? Math.min(3 * 60_000, 20_000 * strikes)
        : Math.min(2 * 60_000, 12_000 * strikes);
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
  for (const k of Array.from(resultCache.keys())) {
    if (k.startsWith(`${id}|`)) resultCache.delete(k);
  }
}

function cacheGet(id: string, q: string): ConverterResult | null {
  const hit = resultCache.get(`${id}|${q}`) || resultCache.get(`${id}|*`);
  if (!hit) return null;
  if (Date.now() - hit.at > RESULT_TTL_MS) {
    resultCache.delete(`${id}|${q}`);
    return null;
  }
  return hit.result;
}

function cacheSet(id: string, q: string, result: ConverterResult) {
  if (resultCache.size > 300) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
  resultCache.set(`${id}|${q}`, { at: Date.now(), result });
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
    return raw
      .map((c) => c.split(';')[0].trim())
      .filter(Boolean)
      .join('; ');
  } catch {
    return '';
  }
}

function isBotChallengeText(status: number, text: string): boolean {
  if (status === 403 || status === 503) {
    const low = text.toLowerCase();
    if (
      low.includes('cf-browser-verification') ||
      low.includes('cf-turnstile') ||
      low.includes('just a moment') ||
      low.includes('challenge-platform') ||
      low.includes('attention required') ||
      low.includes('403 forbidden')
    ) {
      return true;
    }
  }
  const low = text.toLowerCase();
  return low.includes('cf-turnstile-container') || low.includes('challenges.cloudflare.com/turnstile');
}

type SiteProbeOut = {
  result?: ConverterResult;
  reason: string;
  needsPlaywright?: boolean;
};

/* ---------- 1. y2mate.gs Smart HTTP Adapter ---------- */
function decodeXor(b64: string, key: string): string {
  const raw = Buffer.from(b64, 'base64').toString('binary');
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return out;
}

async function scrapeY2MateHttp(id: string, _q: string, signal: AbortSignal): Promise<SiteProbeOut> {
  const baseHeaders = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  const pageRes = await fetch('https://y2mate.gs/', {
    headers: baseHeaders,
    signal: abortAfter(6000, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return {
      reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`,
      needsPlaywright: isBotChallengeText(pageRes.status, html),
    };
  }

  const keyMatch = html.match(/decrypt\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/);
  if (!keyMatch) {
    return { reason: 'token_not_found', needsPlaywright: true };
  }
  const apiKey = decodeXor(keyMatch[1], keyMatch[2]);

  // Discover dynamic endpoint domain from the referenced JS bundle (falls back to etacloud.org)
  let endpointHost = 'etacloud.org';
  let internalEndpoint = 'https://fancy-sea-5d3d.holy-breeze-fec5.workers.dev/?m=i';
  const jsMatch = html.match(/<script[^>]+src=['"]([^'"]*y2mate\.js[^'"]*)['"]/i);
  if (jsMatch?.[1]) {
    try {
      const jsUrl = new URL(jsMatch[1], 'https://y2mate.gs/').toString();
      if (isSafePublicUrl(jsUrl) && new URL(jsUrl).hostname.endsWith('y2mate.gs')) {
        const jsText = await (await fetch(jsUrl, { headers: baseHeaders, signal: abortAfter(5000, signal) })).text();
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

  const apiHeaders = {
    'User-Agent': UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: 'https://y2mate.gs',
    Referer: 'https://y2mate.gs/',
  };

  let downloadURL = '';
  let progressURL = '';
  let title = '';
  let geo = false;

  const authUrl = `https://eta.${endpointHost}/api/v1/auth?api_key=${encodeURIComponent(apiKey)}&_=${Date.now()}`;
  if (!isSafePublicUrl(authUrl)) {
    return { reason: 'unsafe_endpoint', needsPlaywright: false };
  }

  const authRes = await fetch(authUrl, { headers: apiHeaders, signal: abortAfter(5500, signal) });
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
        const baseConv = initJson.convertURL.split('&v=')[0];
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

  // Internal worker endpoint fallback built into y2mate.js
  if (!downloadURL && isSafePublicUrl(internalEndpoint)) {
    const intUrl = `${internalEndpoint}&k=${encodeURIComponent(apiKey)}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`;
    const intRes = await fetch(intUrl, { headers: apiHeaders, signal: abortAfter(6500, signal) });
    const intJson = await intRes.json().catch(() => null);
    if (intRes.ok && intJson && !intJson.error) {
      downloadURL = intJson.downloadURL || '';
      progressURL = intJson.progressURL || '';
      title = typeof intJson.title === 'string' ? intJson.title : '';
    } else if (intRes.status === 403 || authRes.status === 403) {
      return { reason: 'challenge_detected', needsPlaywright: true };
    }
  }

  if (!downloadURL) {
    return {
      reason: authRes.status === 429 ? 'rate_limited' : 'challenge_detected',
      needsPlaywright: authRes.status !== 429,
    };
  }

  if (progressURL && isSafePublicUrl(progressURL) && !geo) {
    for (let i = 0; i < 4; i++) {
      if (signal.aborted) break;
      const pRes = await fetch(`${progressURL}&_=${Date.now()}`, {
        headers: apiHeaders,
        signal: abortAfter(4000, signal),
      }).catch(() => null);
      const pj = await pRes?.json().catch(() => null);
      if (pj?.title && !title) title = pj.title;
      if (pj?.error > 0) return { reason: `y2mate_err_${pj.error}`, needsPlaywright: true };
      if ((pj?.progress ?? 0) >= 3) break;
      await sleep(1600, signal);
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
      },
    },
  };
}

/* ---------- 2. mp3convert.org Smart HTTP Adapter ---------- */
async function scrapeMp3ConvertHttp(id: string, _q: string, signal: AbortSignal): Promise<SiteProbeOut> {
  const pageRes = await fetch('https://mp3convert.org/', {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: abortAfter(6000, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return {
      reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`,
      needsPlaywright: isBotChallengeText(pageRes.status, html),
    };
  }

  const cookie = extractSetCookies(pageRes);
  const hMatch = html.match(/\bvar\s+h\s*=\s*["']([a-f0-9]+)["']/i);
  const hToken = hMatch?.[1] || '';

  // Attempt direct endpoint probe first in case Turnstile token is not strictly enforced for a given session
  const body = new URLSearchParams({ ytb: id, l: 'en', s: hToken });
  const apiRes = await fetch('https://mp3convert.org/api/res_prem.php', {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Origin: 'https://mp3convert.org',
      Referer: 'https://mp3convert.org/',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body.toString(),
    signal: abortAfter(6500, signal),
  });
  const resText = await apiRes.text();

  if (apiRes.ok) {
    const linkMatch =
      resText.match(/href=["'](https?:\/\/[^"']+(?:\.mp3|download|dl)[^"']*)["']/i) ||
      resText.match(/https?:\/\/[^\s"'<>]+\.mp3(?:\?[^\s"'<>]*)?/i);
    if (linkMatch?.[1] || linkMatch?.[0]) {
      const dlUrl = (linkMatch[1] || linkMatch[0]).replace(/&amp;/g, '&');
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

  // mp3convert.org normally gates conversion behind Cloudflare Turnstile -> escalate to Playwright
  if (
    isBotChallengeText(apiRes.status, resText) ||
    html.includes('turnstile') ||
    resText.toLowerCase().includes('turnstile') ||
    resText.toLowerCase().includes('too many requests') ||
    apiRes.status === 403
  ) {
    return { reason: 'challenge_detected', needsPlaywright: true };
  }
  return { reason: 'no_link_http', needsPlaywright: true };
}

/* ---------- 3. youtubemp3free.com Smart HTTP Adapter ---------- */
async function scrapeYoutubeMp3FreeHttp(id: string, _q: string, signal: AbortSignal): Promise<SiteProbeOut> {
  const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const res = await fetch(`https://youtubemp3free.com/index.php?link=${encodeURIComponent(ytUrl)}`, {
    headers: {
      'User-Agent': UA,
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: 'https://youtubemp3free.com/en/',
    },
    signal: abortAfter(8000, signal),
  });

  const text = await res.text();
  if (!res.ok) {
    return {
      reason: isBotChallengeText(res.status, text) ? 'challenge_detected' : `http_${res.status}`,
      needsPlaywright: isBotChallengeText(res.status, text),
    };
  }

  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    return { reason: 'challenge_detected', needsPlaywright: true };
  }

  if (data?.status !== 'success') {
    return { reason: data?.message || 'converter_rejected', needsPlaywright: true };
  }

  const cookie = extractSetCookies(res);
  const title = typeof data?.info?.title === 'string' ? data.info.title : undefined;
  const candidates: string[] = [];

  if (typeof data.mp3 === 'string' && data.mp3.trim()) {
    const rel = data.mp3.trim().replace(/^\/+/, '');
    candidates.push(`https://youtubemp3free.com/${rel}`);
    candidates.push(`https://sern.info/${rel}`);
  }

  if (typeof data.slug === 'string' && data.slug.trim()) {
    const slugPath = data.slug.trim().replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    const slugUrl = `https://sern.info/${slugPath}`;
    if (isSafePublicUrl(slugUrl)) {
      const pageRes = await fetch(slugUrl, {
        headers: {
          'User-Agent': UA,
          Referer: 'https://youtubemp3free.com/en/',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        signal: abortAfter(6000, signal),
      }).catch(() => null);
      if (pageRes?.ok) {
        const pageHtml = await pageRes.text();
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

  for (const url of candidates) {
    if (!isSafePublicUrl(url)) continue;
    const probe = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        Referer: 'https://youtubemp3free.com/en/',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      signal: abortAfter(4500, signal),
    }).catch(() => null);
    const ct = (probe?.headers.get('content-type') || '').toLowerCase();
    if (probe?.ok && !ct.includes('text/html')) {
      return {
        reason: 'ok',
        result: {
          provider: 'youtubemp3free.com',
          mode: 'http',
          url,
          ext: 'mp3',
          title,
          headers: {
            Referer: 'https://youtubemp3free.com/en/',
            ...(cookie ? { Cookie: cookie } : {}),
          },
        },
      };
    }
  }

  return { reason: 'js_required', needsPlaywright: true };
}

async function runSingleSiteHttp(site: ConverterSiteId, id: string, q: string, signal: AbortSignal): Promise<SiteProbeOut> {
  try {
    if (site === 'y2mate.gs') return await scrapeY2MateHttp(id, q, signal);
    if (site === 'mp3convert.org') return await scrapeMp3ConvertHttp(id, q, signal);
    return await scrapeYoutubeMp3FreeHttp(id, q, signal);
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return {
      reason: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'network_error',
      needsPlaywright: err?.name === 'TimeoutError',
    };
  }
}

/* ---------- Stream Verification + Parallel Race ---------- */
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
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: '*/*',
    Referer: `https://${host}/`,
    ...(res.headers || {}),
  };

  try {
    const cdn = await fetch(res.url, {
      redirect: 'follow',
      headers,
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    if (!cdn.ok || !cdn.body) return null;
    if (cdn.url && !isSafePublicUrl(cdn.url)) return null;
    const ct = (cdn.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const len = Number(cdn.headers.get('content-length') || 0);
    if (len > 0 && len < 16_000) return null;
    return cdn;
  } catch (err: any) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return null;
  }
}

export interface ParallelRaceOutcome {
  winner?: { result: ConverterResult; stream: Response };
  attempts: ConverterAttempt[];
  needsPlaywright: boolean;
}

/**
 * Races y2mate.gs, mp3convert.org, and youtubemp3free.com in parallel.
 * The first site that returns a live, verified non-HTML audio stream wins and cancels the others.
 */
export async function raceConverterSitesHttp(
  id: string,
  q: string,
  signal?: AbortSignal,
  budgetMs = 15_000,
): Promise<ParallelRaceOutcome> {
  const attempts: ConverterAttempt[] = [];

  // 0) Instant cache hit
  const cached = cacheGet(id, q);
  if (cached) {
    const cacheSig = signal ? AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]) : AbortSignal.timeout(budgetMs);
    const stream = await fetchConverterAudioStream(cached, cacheSig).catch(() => null);
    if (stream) {
      attempts.push({ provider: cached.provider, ok: true, mode: cached.mode, reason: 'cache', ms: 0 });
      return { winner: { result: cached, stream }, attempts, needsPlaywright: false };
    }
    invalidateConverterCache(id);
  }

  // Prefer sites not currently cooling down; if all are cooling, try all anyway
  const active = CONVERTER_SITES.filter((s) => !isSiteCooling(s));
  const candidates = active.length > 0 ? active : CONVERTER_SITES;
  const racerCtls = new Map<ConverterSiteId, AbortController>();
  for (const s of candidates) racerCtls.set(s, new AbortController());

  const onParentAbort = () => {
    for (const ctl of racerCtls.values()) ctl.abort();
  };
  signal?.addEventListener('abort', onParentAbort, { once: true });
  const budgetTimer = setTimeout(() => {
    for (const ctl of racerCtls.values()) ctl.abort();
  }, budgetMs);

  let needsPlaywright = false;

  try {
    const winner = await Promise.any(
      candidates.map(async (site) => {
        const ctl = racerCtls.get(site)!;
        const t0 = Date.now();
        const out = await runSingleSiteHttp(site, id, q, ctl.signal);
        const ms = Date.now() - t0;

        if (!out.result) {
          if (out.needsPlaywright) needsPlaywright = true;
          markSiteBad(site, out.reason, ms, 'http');
          attempts.push({
            provider: site,
            ok: false,
            mode: 'http',
            needsPlaywright: out.needsPlaywright,
            reason: out.reason,
            ms,
          });
          throw new Error(out.reason);
        }

        const stream = await fetchConverterAudioStream(out.result, ctl.signal);
        if (!stream) {
          needsPlaywright = true;
          markSiteBad(site, 'cdn_stream_invalid', ms, 'http');
          attempts.push({
            provider: site,
            ok: false,
            mode: 'http',
            needsPlaywright: true,
            reason: 'cdn_stream_invalid',
            ms,
          });
          throw new Error('cdn_stream_invalid');
        }

        markSiteOk(site, ms, 'http');
        cacheSet(id, q, out.result);
        attempts.push({ provider: site, ok: true, mode: 'http', ms });
        // Cancel only the slower losing racers; leave the winner's controller alive so stream.body stays open
        for (const [otherSite, otherCtl] of racerCtls.entries()) {
          if (otherSite !== site) otherCtl.abort();
        }
        return { result: out.result, stream };
      }),
    );

    return { winner, attempts, needsPlaywright: false };
  } catch {
    return { attempts, needsPlaywright };
  } finally {
    clearTimeout(budgetTimer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}
