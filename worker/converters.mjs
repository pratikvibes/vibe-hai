import { existsSync, statSync, unlinkSync, writeFileSync } from 'node:fs';

export const CONVERTER_SITES = ['y2mate.gs', 'mp3convert.org', 'youtubemp3free.com'];

const UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
];

function pickUa(seed = 0) {
  return UA_POOL[Math.abs(seed) % UA_POOL.length];
}

function browserNavHeaders(ua, referer) {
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

function browserApiHeaders(ua, origin, referer, extra = {}) {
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
    ...extra,
  };
}

/* ---------- Public URL Safety Validation ---------- */
function isPrivateIpOrHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (h === '::1' || h === '::' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (!h.includes('.') && !ipv4) return true;
  return false;
}

export function isSafePublicUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password) return false;
    return !isPrivateIpOrHost(u.hostname);
  } catch {
    return false;
  }
}

/* ---------- Health, Cooldowns & Cache ---------- */
const siteCool = new Map();
const siteStats = new Map();
const resultCache = new Map();
const RESULT_TTL_MS = 10 * 60_000;

function recordSiteStat(site, ok, ms, mode, reason) {
  const prev = siteStats.get(site) || { attempts: 0, successes: 0, totalMs: 0, lastMode: null, lastReason: null };
  prev.attempts += 1;
  if (ok) prev.successes += 1;
  prev.totalMs += ms;
  prev.lastMode = mode;
  prev.lastReason = ok ? null : reason || 'failed';
  siteStats.set(site, prev);
}

function markSiteOk(site, ms, mode) {
  siteCool.delete(site);
  recordSiteStat(site, true, ms, mode);
}

function markSiteBad(site, reason, ms, mode) {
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

function isSiteCooling(site) {
  const c = siteCool.get(site);
  return !!c && c.until > Date.now();
}

export function getWorkerConverterHealth() {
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

export function invalidateWorkerConverterCache(id) {
  for (const k of Array.from(resultCache.keys())) {
    if (k.startsWith(`${id}|`)) resultCache.delete(k);
  }
}

function cacheGet(id, q) {
  const hit = resultCache.get(`${id}|${q}`) || resultCache.get(`${id}|*`);
  if (!hit) return null;
  if (Date.now() - hit.at > RESULT_TTL_MS) {
    resultCache.delete(`${id}|${q}`);
    return null;
  }
  return hit.result;
}

function cacheSet(id, q, result) {
  if (resultCache.size > 300) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
  resultCache.set(`${id}|${q}`, { at: Date.now(), result });
}

/* ---------- Utilities ---------- */
function abortAfter(ms, parent) {
  const t = AbortSignal.timeout(Math.max(400, ms));
  return parent ? AbortSignal.any([parent, t]) : t;
}

function sleep(ms, signal) {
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

function extractSetCookies(res) {
  try {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    const fallback = !list.length ? res.headers.get('set-cookie') : null;
    const raw = list.length ? list : fallback ? [fallback] : [];
    return raw.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
  } catch {
    return '';
  }
}

function mergeCookies(a, b) {
  const jar = new Map();
  for (const part of `${a};${b}`.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) jar.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
  }
  return Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

function isBotChallengeText(status, text) {
  const low = String(text || '').toLowerCase();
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

function decodeXor(b64, key) {
  const raw = Buffer.from(b64, 'base64').toString('binary');
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return out;
}

async function downloadConverterToFile(res, destPath, signal) {
  if (!isSafePublicUrl(res.url)) return { ok: false, error: 'unsafe_url' };
  let host = '';
  try {
    host = new URL(res.url).host;
  } catch {
    return { ok: false, error: 'bad_url' };
  }
  const ua = pickUa(0);
  const profiles = [
    { 'User-Agent': ua, Accept: '*/*', Referer: `https://${host}/`, ...(res.headers || {}) },
    { 'User-Agent': ua, Accept: '*/*' },
  ];

  let lastErr = 'fetch_failed';
  for (let i = 0; i < profiles.length; i++) {
    try {
      const r = await fetch(res.url, {
        redirect: 'follow',
        headers: profiles[i],
        signal: abortAfter(20_000, signal),
      });
      if (!r.ok) {
        lastErr = `http_${r.status}`;
        continue;
      }
      if (r.url && !isSafePublicUrl(r.url)) return { ok: false, error: 'unsafe_redirect' };
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        lastErr = 'html_response';
        continue;
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 16_000) {
        lastErr = `small_payload_${buf.length}`;
        continue;
      }
      const head = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
      if (head.startsWith('<!doctype') || head.startsWith('<html')) {
        lastErr = 'html_payload';
        continue;
      }
      writeFileSync(destPath, buf);
      return { ok: true, size: buf.length };
    } catch (err) {
      if (err?.name === 'AbortError' && signal?.aborted) return { ok: false, aborted: true, error: 'aborted' };
      lastErr = err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'fetch_failed';
    }
  }
  return { ok: false, error: lastErr };
}

/* ---------- Stage 1: Smart HTTP Adapters ---------- */
async function scrapeY2MateHttp(id, signal, uaSeed = 0) {
  const ua = pickUa(uaSeed);
  const pageRes = await fetch('https://y2mate.gs/', {
    headers: browserNavHeaders(ua),
    signal: abortAfter(6500, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return { reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`, needsRender: true };
  }

  let cookie = extractSetCookies(pageRes);
  const keyMatch = html.match(/decrypt\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/);
  if (!keyMatch) return { reason: 'token_not_found', needsRender: true };
  const apiKey = decodeXor(keyMatch[1], keyMatch[2]);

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
  if (!isSafePublicUrl(authUrl)) return { reason: 'unsafe_endpoint' };
  const authRes = await fetch(authUrl, { headers: apiHeaders, signal: abortAfter(5500, signal) });
  lastStatus = authRes.status;
  if (authRes.ok) {
    const authJson = await authRes.json().catch(() => null);
    if (authJson?.key && !authJson?.error) {
      geo = !!authJson.geo;
      const initRes = await fetch(`https://eta.${endpointHost}/api/v1/init?_=${Date.now()}`, {
        headers: { ...apiHeaders, Authorization: `Bearer ${authJson.key}` },
        signal: abortAfter(5500, signal),
      });
      const initJson = await initRes.json().catch(() => null);
      if (initRes.ok && initJson?.convertURL && isSafePublicUrl(initJson.convertURL)) {
        const baseConv = String(initJson.convertURL).split('&v=')[0];
        let convRes = await fetch(`${baseConv}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`, { headers: apiHeaders, signal: abortAfter(7000, signal) });
        let convJson = await convRes.json().catch(() => null);
        if (convRes.ok && convJson?.redirect === 1 && convJson?.redirectURL && isSafePublicUrl(convJson.redirectURL)) {
          convRes = await fetch(`${String(convJson.redirectURL).split('&v=')[0]}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`, { headers: apiHeaders, signal: abortAfter(7000, signal) });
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

  if (!downloadURL && isSafePublicUrl(internalEndpoint)) {
    const intRes = await fetch(`${internalEndpoint}&k=${encodeURIComponent(apiKey)}&v=${encodeURIComponent(id)}&f=mp3&_=${Date.now()}`, {
      headers: apiHeaders,
      signal: abortAfter(6500, signal),
    });
    lastStatus = intRes.status || lastStatus;
    const intJson = await intRes.json().catch(() => null);
    if (intRes.ok && intJson && !intJson.error) {
      downloadURL = intJson.downloadURL || '';
      progressURL = intJson.progressURL || '';
      title = typeof intJson.title === 'string' ? intJson.title : '';
    }
  }

  if (!downloadURL) {
    return { reason: lastStatus === 429 ? 'rate_limited' : 'challenge_detected', needsRender: true };
  }

  if (progressURL && isSafePublicUrl(progressURL) && !geo) {
    for (let i = 0; i < 8; i++) {
      if (signal.aborted) break;
      const pj = await (await fetch(`${progressURL}&_=${Date.now()}`, { headers: apiHeaders, signal: abortAfter(4000, signal) }).catch(() => null))?.json().catch(() => null);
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
      headers: { Referer: 'https://y2mate.gs/', Origin: 'https://y2mate.gs', ...(cookie ? { Cookie: cookie } : {}) },
    },
  };
}

async function scrapeMp3ConvertHttp(id, signal, uaSeed = 0) {
  const ua = pickUa(uaSeed);
  const pageRes = await fetch('https://mp3convert.org/', {
    headers: browserNavHeaders(ua),
    signal: abortAfter(6500, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return { reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`, needsRender: true };
  }

  const cookie = extractSetCookies(pageRes);
  const hToken = html.match(/\bvar\s+h\s*=\s*["']([a-f0-9]+)["']/i)?.[1] || '';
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
            headers: { Referer: 'https://mp3convert.org/', ...(cookie ? { Cookie: cookie } : {}) },
          },
        };
      }
    }
  }

  return {
    reason: apiRes.status === 429 || resText.toLowerCase().includes('too many requests') ? 'rate_limited' : 'challenge_detected',
    needsRender: true,
  };
}

async function probeRangeAudioUrl(url, headers, signal) {
  if (!isSafePublicUrl(url)) return false;
  try {
    const r = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { ...headers, Range: 'bytes=0-2047' },
      signal: abortAfter(4500, signal),
    });
    if (!r.ok && r.status !== 206) return false;
    if (r.url && !isSafePublicUrl(r.url)) return false;
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return false;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length >= 256;
  } catch {
    return false;
  }
}

async function scrapeYoutubeMp3FreeHttp(id, signal, uaSeed = 0) {
  const ua = pickUa(uaSeed);
  const basePage = await fetch('https://youtubemp3free.com/en/', {
    headers: browserNavHeaders(ua),
    signal: abortAfter(6000, signal),
  }).catch(() => null);

  let cookie = basePage ? extractSetCookies(basePage) : '';
  const discoveredHosts = new Set(['youtubemp3free.com', 'sern.info']);

  if (basePage?.ok) {
    const baseHtml = await basePage.text().catch(() => '');
    const jsPath = baseHtml.match(/<script[^>]+src=["']([^"']*yt\.js[^"']*)["']/i)?.[1];
    if (jsPath) {
      try {
        const jsUrl = new URL(jsPath, 'https://youtubemp3free.com/en/').toString();
        if (isSafePublicUrl(jsUrl)) {
          const jsText = await (await fetch(jsUrl, { headers: browserNavHeaders(ua, 'https://youtubemp3free.com/en/'), signal: abortAfter(4500, signal) })).text();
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
    return { reason: isBotChallengeText(res.status, text) ? 'challenge_detected' : `http_${res.status}`, needsRender: true };
  }

  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    return { reason: 'challenge_detected', needsRender: true };
  }
  if (data?.status !== 'success') {
    return { reason: data?.message || 'converter_rejected', needsRender: true };
  }

  const title = typeof data?.info?.title === 'string' ? data.info.title : undefined;
  const candidates = [];

  if (typeof data.mp3 === 'string' && data.mp3.trim()) {
    const rel = data.mp3.trim().replace(/^\/+/, '');
    if (/^https?:\/\//i.test(rel)) candidates.push(rel);
    else for (const h of discoveredHosts) candidates.push(`https://${h}/${rel}`);
  }
  if (typeof data.slug === 'string' && data.slug.trim()) {
    const slugPath = data.slug.trim().replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    for (const h of discoveredHosts) {
      if (h === 'youtubemp3free.com') continue;
      const slugUrl = `https://${h}/${slugPath}`;
      if (!isSafePublicUrl(slugUrl)) continue;
      const pr = await fetch(slugUrl, {
        headers: { ...browserNavHeaders(ua, 'https://youtubemp3free.com/en/'), ...(cookie ? { Cookie: cookie } : {}) },
        signal: abortAfter(5500, signal),
      }).catch(() => null);
      if (pr?.ok && !pr.url.endsWith('/youtu.be')) {
        const ph = await pr.text().catch(() => '');
        for (const m of ph.matchAll(/href=["'](https?:\/\/[^"']+\.mp3(?:\?[^"']*)?)["']/gi)) {
          if (isSafePublicUrl(m[1])) candidates.push(m[1]);
        }
      }
    }
  }

  const dlHeaders = { 'User-Agent': ua, Referer: 'https://youtubemp3free.com/en/', ...(cookie ? { Cookie: cookie } : {}) };
  for (let pass = 0; pass < 2; pass++) {
    if (pass > 0) await sleep(1500, signal);
    for (const url of candidates) {
      if (await probeRangeAudioUrl(url, dlHeaders, signal)) {
        return {
          reason: 'ok',
          result: { provider: 'youtubemp3free.com', mode: 'http', url, ext: 'mp3', title, headers: dlHeaders },
        };
      }
    }
  }

  return { reason: 'js_required', needsRender: true };
}

async function runSingleSiteHttp(site, id, signal, uaSeed = 0) {
  try {
    if (site === 'y2mate.gs') return await scrapeY2MateHttp(id, signal, uaSeed);
    if (site === 'mp3convert.org') return await scrapeMp3ConvertHttp(id, signal, uaSeed);
    return await scrapeYoutubeMp3FreeHttp(id, signal, uaSeed);
  } catch (err) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return { reason: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'network_error', needsRender: true };
  }
}

/* ---------- Stage 2: Stealth Playwright Render Pool ---------- */
let pwBrowser = null;
let pwLaunching = null;
let pwAvailable = null;

const MAX_RENDER_JOBS = Math.max(1, Math.min(4, Number(process.env.MAX_RENDER_JOBS || 2) || 2));
let activeRenders = 0;
const renderWaiters = [];

function acquireRenderSlot(signal) {
  if (activeRenders < MAX_RENDER_JOBS) {
    activeRenders++;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const entry = {
      done: false,
      timer: null,
      resolve: (ok) => {
        if (entry.done) return;
        entry.done = true;
        if (entry.timer) clearTimeout(entry.timer);
        resolve(ok);
      },
    };
    entry.timer = setTimeout(() => {
      const idx = renderWaiters.indexOf(entry);
      if (idx >= 0) renderWaiters.splice(idx, 1);
      entry.resolve(false);
    }, 8_000);
    if (signal) {
      signal.addEventListener('abort', () => entry.resolve(false), { once: true });
    }
    renderWaiters.push(entry);
  });
}

function releaseRenderSlot() {
  const next = renderWaiters.shift();
  if (next && !next.done) {
    next.resolve(true);
    return;
  }
  activeRenders = Math.max(0, activeRenders - 1);
}

async function getPlaywrightBrowser() {
  if (pwBrowser && pwBrowser.isConnected()) return pwBrowser;
  if (pwLaunching) return pwLaunching;

  pwLaunching = (async () => {
    try {
      const pw = await import('playwright');
      const chromium = pw.chromium || pw.default?.chromium;
      if (!chromium) {
        pwAvailable = false;
        return null;
      }
      const ws = process.env.BROWSER_WS_ENDPOINT?.trim();
      const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() || undefined;
      const browser = ws
        ? await chromium.connectOverCDP(ws, { timeout: 10_000 })
        : await chromium.launch({
            headless: true,
            ...(executablePath ? { executablePath } : {}),
            args: [
              '--no-sandbox',
              '--disable-setuid-sandbox',
              '--disable-dev-shm-usage',
              '--disable-gpu',
              '--disable-blink-features=AutomationControlled',
              '--window-size=1280,800',
            ],
          });
      browser.on('disconnected', () => {
        if (pwBrowser === browser) pwBrowser = null;
      });
      pwBrowser = browser;
      pwAvailable = true;
      return browser;
    } catch (err) {
      pwAvailable = false;
      console.warn('[worker] Playwright Chromium unavailable:', err?.message || err);
      return null;
    } finally {
      pwLaunching = null;
    }
  })();

  return pwLaunching;
}

export function getPlaywrightStatus() {
  return {
    available: pwAvailable,
    connected: !!(pwBrowser && pwBrowser.isConnected()),
    activeRenders,
    maxRenderJobs: MAX_RENDER_JOBS,
  };
}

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

async function prepareIsolatedPage(browser, uaSeed = 0) {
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
    if (!window.chrome) window.chrome = {};
    if (!window.chrome.runtime) window.chrome.runtime = {};
    try {
      const origQuery = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = (p) =>
        p?.name === 'notifications' ? Promise.resolve({ state: Notification.permission }) : origQuery(p);
    } catch {}
    try {
      const getParam = WebGLRenderingContext.prototype.getParameter;
      WebGLRenderingContext.prototype.getParameter = function (param) {
        if (param === 37445) return 'Intel Inc.';
        if (param === 37446) return 'Intel Iris OpenGL Engine';
        return getParam.call(this, param);
      };
    } catch {}
  });
  context.on('page', (popup) => {
    popup.close().catch(() => {});
  });
  await context.route('**/*', (route) => {
    const req = route.request();
    const url = req.url();
    const type = req.resourceType();
    if (AD_BLOCK_HOSTS.some((h) => url.includes(h))) {
      return route.abort();
    }
    const isCf = url.includes('cloudflare.com') || url.includes('turnstile') || url.includes('cloudflareinsights');
    if (!isCf && (type === 'media' || (type === 'image' && !url.includes('mp3convert')))) {
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  return { context, page, ua };
}

async function verifySavedFile(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    const st = statSync(filePath);
    if (st.size < 16_000) return null;
    return st.size;
  } catch {
    return null;
  }
}

async function inPageSaveAudioToFile(page, targetUrl, destPath) {
  if (!isSafePublicUrl(targetUrl)) return null;
  try {
    const b64 = await page.evaluate(async (u) => {
      try {
        const r = await fetch(u, { credentials: 'include' });
        if (!r.ok) return null;
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) return null;
        const ab = await r.arrayBuffer();
        if (ab.byteLength < 16000 || ab.byteLength > 40 * 1024 * 1024) return null;
        const bytes = new Uint8Array(ab);
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
      } catch {
        return null;
      }
    }, targetUrl);
    if (!b64) return null;
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 16_000) return null;
    writeFileSync(destPath, buf);
    return buf.length;
  } catch {
    return null;
  }
}

async function contextCookiesHeader(context, targetUrl) {
  try {
    const cookies = await context.cookies([targetUrl]);
    return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  } catch {
    return '';
  }
}

async function renderY2MatePlaywright(browser, id, destPath, signal, uaSeed = 0) {
  const { context, page } = await prepareIsolatedPage(browser, uaSeed);
  let capturedDownloadUrl = '';
  let capturedTitle = '';

  try {
    page.on('response', async (resp) => {
      try {
        const u = resp.url();
        if (u.includes('etacloud.org') || u.includes('workers.dev') || u.includes('convert')) {
          const j = await resp.json().catch(() => null);
          if (j?.title && !capturedTitle) capturedTitle = j.title;
          if (j?.downloadURL && !capturedDownloadUrl) capturedDownloadUrl = j.downloadURL;
        }
      } catch {}
    });

    await page.goto(`https://y2mate.gs/#${id}/mp3`, { waitUntil: 'domcontentloaded', timeout: 14_000 });
    await sleep(900, signal);

    const inProgress = await page.locator('.form__input--progress').isVisible().catch(() => false);
    if (!inProgress) {
      await page.fill('#link', `https://www.youtube.com/watch?v=${id}`, { timeout: 4000 }).catch(() => {});
      await page.locator('.form__formats button:has-text("MP3")').click({ timeout: 3000 }).catch(() => {});
      await page.click('form button[type="submit"]', { timeout: 4000 }).catch(() => {});
    }

    const dlBtn = page.locator('.form__actions--download button.download:not([disabled])');
    await dlBtn.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});

    if (await dlBtn.isVisible().catch(() => false)) {
      const downloadPromise = page.waitForEvent('download', { timeout: 16_000 }).catch(() => null);
      await dlBtn.click({ timeout: 4000 }).catch(() => {});
      const dl = await downloadPromise;
      if (dl) {
        await dl.saveAs(destPath);
        const size = await verifySavedFile(destPath);
        if (size) {
          return {
            ok: true,
            size,
            result: { provider: 'y2mate.gs', mode: 'playwright', url: dl.url(), ext: 'mp3', title: capturedTitle || undefined },
          };
        }
      }
    }

    if (capturedDownloadUrl && isSafePublicUrl(capturedDownloadUrl)) {
      const fullUrl = `${capturedDownloadUrl}&v=${encodeURIComponent(id)}&f=mp3&r=y2mate.gs`;
      const inPageSize = await inPageSaveAudioToFile(page, fullUrl, destPath);
      if (inPageSize) {
        return {
          ok: true,
          size: inPageSize,
          result: { provider: 'y2mate.gs', mode: 'playwright', url: fullUrl, ext: 'mp3', title: capturedTitle || undefined },
        };
      }
      const cookie = await contextCookiesHeader(context, fullUrl);
      const resObj = {
        provider: 'y2mate.gs',
        mode: 'playwright',
        url: fullUrl,
        ext: 'mp3',
        title: capturedTitle || undefined,
        headers: { Referer: 'https://y2mate.gs/', Origin: 'https://y2mate.gs', ...(cookie ? { Cookie: cookie } : {}) },
      };
      const dl = await downloadConverterToFile(resObj, destPath, signal);
      if (dl.ok) return { ok: true, size: dl.size, result: resObj };
    }
    return { ok: false, reason: 'y2mate_render_no_link' };
  } catch (err) {
    return { ok: false, reason: err?.message?.slice(0, 80) || 'y2mate_render_error' };
  } finally {
    await context.close().catch(() => {});
  }
}

async function renderMp3ConvertPlaywright(browser, id, destPath, signal, uaSeed = 0) {
  const { context, page } = await prepareIsolatedPage(browser, uaSeed);
  let interceptedUrl = '';

  try {
    page.on('response', async (resp) => {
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

    const tsContainer = page.locator('#cf-turnstile-container');
    await tsContainer.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    if (await tsContainer.isVisible().catch(() => false)) {
      await sleep(2200, signal);
      const tokenVal = await page.locator('[name="cf-turnstile-response"]').inputValue().catch(() => '');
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
      const inPageSize = await inPageSaveAudioToFile(page, href, destPath);
      if (inPageSize) {
        return { ok: true, size: inPageSize, result: { provider: 'mp3convert.org', mode: 'playwright', url: href, ext: 'mp3' } };
      }
      const cookie = await contextCookiesHeader(context, href);
      const resObj = {
        provider: 'mp3convert.org',
        mode: 'playwright',
        url: href,
        ext: 'mp3',
        headers: { Referer: 'https://mp3convert.org/', ...(cookie ? { Cookie: cookie } : {}) },
      };
      const dl = await downloadConverterToFile(resObj, destPath, signal);
      if (dl.ok) return { ok: true, size: dl.size, result: resObj };
    }

    if (await linkLoc.isVisible().catch(() => false)) {
      const dlPromise = page.waitForEvent('download', { timeout: 15_000 }).catch(() => null);
      await linkLoc.click({ timeout: 4000 }).catch(() => {});
      const dl = await dlPromise;
      if (dl) {
        await dl.saveAs(destPath);
        const size = await verifySavedFile(destPath);
        if (size) {
          return {
            ok: true,
            size,
            result: { provider: 'mp3convert.org', mode: 'playwright', url: dl.url(), ext: 'mp3' },
          };
        }
      }
    }

    return { ok: false, reason: 'mp3convert_render_no_link' };
  } catch (err) {
    return { ok: false, reason: err?.message?.slice(0, 80) || 'mp3convert_render_error' };
  } finally {
    await context.close().catch(() => {});
  }
}

async function renderYoutubeMp3FreePlaywright(browser, id, destPath, signal, uaSeed = 0) {
  const { context, page } = await prepareIsolatedPage(browser, uaSeed);
  let jsonMp3 = '';
  let jsonTitle = '';

  try {
    page.on('response', async (resp) => {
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
        const inPageSize = await inPageSaveAudioToFile(page, abs, destPath);
        if (inPageSize) {
          return { ok: true, size: inPageSize, result: { provider: 'youtubemp3free.com', mode: 'playwright', url: abs, ext: 'mp3', title: jsonTitle || undefined } };
        }
        const cookie = await contextCookiesHeader(context, abs);
        const resObj = {
          provider: 'youtubemp3free.com',
          mode: 'playwright',
          url: abs,
          ext: 'mp3',
          title: jsonTitle || undefined,
          headers: { Referer: page.url(), ...(cookie ? { Cookie: cookie } : {}) },
        };
        const dl = await downloadConverterToFile(resObj, destPath, signal);
        if (dl.ok) return { ok: true, size: dl.size, result: resObj };
      }
    }

    const dl = await dlPromise;
    if (dl) {
      await dl.saveAs(destPath);
      const size = await verifySavedFile(destPath);
      if (size) {
        return {
          ok: true,
          size,
          result: { provider: 'youtubemp3free.com', mode: 'playwright', url: dl.url(), ext: 'mp3', title: jsonTitle || undefined },
        };
      }
    }

    if (jsonMp3) {
      const origin = new URL(page.url()).origin;
      const abs = `${origin}/${jsonMp3.replace(/^\/+/, '')}`;
      if (isSafePublicUrl(abs)) {
        const cookie = await contextCookiesHeader(context, abs);
        const resObj = {
          provider: 'youtubemp3free.com',
          mode: 'playwright',
          url: abs,
          ext: 'mp3',
          title: jsonTitle || undefined,
          headers: { Referer: page.url(), ...(cookie ? { Cookie: cookie } : {}) },
        };
        const fd = await downloadConverterToFile(resObj, destPath, signal);
        if (fd.ok) return { ok: true, size: fd.size, result: resObj };
      }
    }

    return { ok: false, reason: 'ytmp3free_render_no_link' };
  } catch (err) {
    return { ok: false, reason: err?.message?.slice(0, 80) || 'ytmp3free_render_error' };
  } finally {
    await context.close().catch(() => {});
  }
}

/* ---------- 45-Second Multi-Retry Orchestrator ---------- */
async function runHttpWaveToFile(id, q, candidates, outRawPath, wave, budgetMs, signal, attempts) {
  const racerCtls = new Map();
  for (const s of candidates) racerCtls.set(s, new AbortController());

  const onParentAbort = () => {
    for (const ctl of racerCtls.values()) ctl.abort();
  };
  signal?.addEventListener('abort', onParentAbort, { once: true });
  const budgetTimer = setTimeout(() => {
    for (const ctl of racerCtls.values()) ctl.abort();
  }, budgetMs);

  try {
    const winner = await Promise.any(
      candidates.map(async (site, idx) => {
        const ctl = racerCtls.get(site);
        const t0 = Date.now();
        const out = await runSingleSiteHttp(site, id, ctl.signal, wave - 1);
        const ms = Date.now() - t0;

        if (!out.result) {
          markSiteBad(site, out.reason, ms, 'http');
          attempts.push({ provider: site, ok: false, mode: 'http', reason: out.reason, ms, wave });
          throw new Error(out.reason);
        }

        const filePath = `${outRawPath}.w${wave}h${idx}`;
        const dl = await downloadConverterToFile(out.result, filePath, ctl.signal);
        if (!dl.ok) {
          try { if (existsSync(filePath)) unlinkSync(filePath); } catch {}
          markSiteBad(site, dl.error || 'cdn_failed', ms, 'http');
          attempts.push({ provider: site, ok: false, mode: 'http', reason: dl.error || 'cdn_failed', ms, wave });
          throw new Error(dl.error || 'cdn_failed');
        }

        markSiteOk(site, ms, 'http');
        cacheSet(id, q, out.result);
        attempts.push({ provider: site, ok: true, mode: 'http', ms, wave });
        for (const [otherSite, otherCtl] of racerCtls.entries()) {
          if (otherSite !== site) otherCtl.abort();
        }
        return { result: out.result, filePath, size: dl.size };
      }),
    );
    return winner;
  } catch {
    return null;
  } finally {
    clearTimeout(budgetTimer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

async function runPlaywrightWaveToFile(id, q, candidates, outRawPath, wave, budgetMs, signal, attempts) {
  const gotSlot = await acquireRenderSlot(signal);
  if (!gotSlot) {
    attempts.push({ provider: candidates[0] || 'y2mate.gs', ok: false, mode: 'playwright', reason: 'render_pool_busy', ms: 0, wave });
    return null;
  }

  try {
    const browser = await getPlaywrightBrowser();
    if (!browser) {
      attempts.push({ provider: candidates[0] || 'y2mate.gs', ok: false, mode: 'playwright', reason: 'playwright_unavailable', ms: 0, wave });
      return null;
    }

    const racerCtls = new Map();
    for (const s of candidates) racerCtls.set(s, new AbortController());
    const onParentAbort = () => {
      for (const ctl of racerCtls.values()) ctl.abort();
    };
    signal?.addEventListener('abort', onParentAbort, { once: true });
    const budgetTimer = setTimeout(() => {
      for (const ctl of racerCtls.values()) ctl.abort();
    }, budgetMs);

    try {
      return await Promise.any(
        candidates.map(async (site, idx) => {
          const ctl = racerCtls.get(site);
          const filePath = `${outRawPath}.w${wave}pw${idx}`;
          const t0 = Date.now();
          const out =
            site === 'y2mate.gs'
              ? await renderY2MatePlaywright(browser, id, filePath, ctl.signal, wave - 1)
              : site === 'mp3convert.org'
                ? await renderMp3ConvertPlaywright(browser, id, filePath, ctl.signal, wave - 1)
                : await renderYoutubeMp3FreePlaywright(browser, id, filePath, ctl.signal, wave - 1);
          const ms = Date.now() - t0;

          if (!out.ok || !out.result) {
            try { if (existsSync(filePath)) unlinkSync(filePath); } catch {}
            markSiteBad(site, out.reason || 'render_failed', ms, 'playwright');
            attempts.push({ provider: site, ok: false, mode: 'playwright', reason: out.reason || 'render_failed', ms, wave });
            throw new Error(out.reason || 'render_failed');
          }

          markSiteOk(site, ms, 'playwright');
          cacheSet(id, q, out.result);
          attempts.push({ provider: site, ok: true, mode: 'playwright', ms, wave });
          for (const [otherSite, otherCtl] of racerCtls.entries()) {
            if (otherSite !== site) otherCtl.abort();
          }
          return { result: out.result, filePath, size: out.size };
        }),
      );
    } catch {
      return null;
    } finally {
      clearTimeout(budgetTimer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  } finally {
    releaseRenderSlot();
  }
}

export async function resolveConverterSitesToFile45s(id, q, outRawPath, signal, { skipHttp = false, budgetMs = 45_000 } = {}) {
  const attempts = [];
  const startedAt = Date.now();
  const rootSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]) : AbortSignal.timeout(budgetMs);
  const remaining = () => Math.max(0, budgetMs - (Date.now() - startedAt));

  // 0) Instant URL cache hit
  const cached = cacheGet(id, q);
  if (cached) {
    const tmpPath = `${outRawPath}.cache`;
    const dl = await downloadConverterToFile(cached, tmpPath, abortAfter(Math.min(12_000, remaining()), rootSignal));
    if (dl.ok) {
      attempts.push({ provider: cached.provider, ok: true, mode: cached.mode, reason: 'cache', ms: 0, wave: 0 });
      return { winner: { result: cached, filePath: tmpPath, size: dl.size }, attempts };
    }
    try { if (existsSync(tmpPath)) unlinkSync(tmpPath); } catch {}
    invalidateWorkerConverterCache(id);
  }

  const active = CONVERTER_SITES.filter((s) => !isSiteCooling(s));
  const initialCandidates = active.length > 0 ? active : CONVERTER_SITES;

  // Wave 1: Smart Parallel HTTP Race (0–10s)
  if (!skipHttp && remaining() >= 2000 && !rootSignal.aborted) {
    const w1Winner = await runHttpWaveToFile(id, q, initialCandidates, outRawPath, 1, Math.min(10_500, remaining()), rootSignal, attempts);
    if (w1Winner) return { winner: w1Winner, attempts };
  }

  // Wave 2: Stealth Playwright Parallel Race (~10–33s)
  if (remaining() >= 5000 && !rootSignal.aborted) {
    const w2Winner = await runPlaywrightWaveToFile(id, q, CONVERTER_SITES, outRawPath, 2, Math.min(23_000, remaining()), rootSignal, attempts);
    if (w2Winner) return { winner: w2Winner, attempts };
  }

  // Wave 3: Multi-Retry Pass within remaining 45s budget
  const retrySites = CONVERTER_SITES.filter((s) => {
    const last = [...attempts].reverse().find((a) => a.provider === s);
    return !last || last.reason !== 'rate_limited';
  });
  if (retrySites.length > 0 && remaining() >= 4500 && !rootSignal.aborted) {
    await sleep(600, rootSignal).catch(() => {});
    const w3Winner = await runPlaywrightWaveToFile(id, q, retrySites, outRawPath, 3, remaining() - 300, rootSignal, attempts);
    if (w3Winner) return { winner: w3Winner, attempts };
  }

  return { attempts };
}
