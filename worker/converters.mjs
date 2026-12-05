import { existsSync, statSync, unlinkSync, writeFileSync } from 'node:fs';

export const CONVERTER_SITES = ['y2mate.gs', 'mp3convert.org', 'youtubemp3free.com'];

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* ---------- SSRF / Public URL Safety ---------- */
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
      ? Math.min(8 * 60_000, 45_000 * strikes)
      : reason === 'challenge_detected'
        ? Math.min(3 * 60_000, 20_000 * strikes)
        : Math.min(2 * 60_000, 12_000 * strikes);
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

function isBotChallengeText(status, text) {
  const low = String(text || '').toLowerCase();
  if (status === 403 || status === 503) {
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
  try {
    const r = await fetch(res.url, {
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        Accept: '*/*',
        Referer: `https://${host}/`,
        ...(res.headers || {}),
      },
      signal: abortAfter(22_000, signal),
    });
    if (!r.ok) return { ok: false, status: r.status, error: `http_${r.status}` };
    if (r.url && !isSafePublicUrl(r.url)) return { ok: false, error: 'unsafe_redirect' };
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return { ok: false, error: 'html_response' };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 16_000) return { ok: false, error: `small_payload_${buf.length}` };
    writeFileSync(destPath, buf);
    return { ok: true, size: buf.length };
  } catch (err) {
    if (err?.name === 'AbortError' && signal?.aborted) return { ok: false, aborted: true, error: 'aborted' };
    return { ok: false, error: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'fetch_failed' };
  }
}

/* ---------- Stage 1: Smart HTTP Adapters ---------- */
async function scrapeY2MateHttp(id, _q, signal) {
  const baseHeaders = { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };
  const pageRes = await fetch('https://y2mate.gs/', { headers: baseHeaders, signal: abortAfter(6000, signal) });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return { reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`, needsPlaywright: true };
  }

  const keyMatch = html.match(/decrypt\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/);
  if (!keyMatch) return { reason: 'token_not_found', needsPlaywright: true };
  const apiKey = decodeXor(keyMatch[1], keyMatch[2]);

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

  const apiHeaders = { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', Origin: 'https://y2mate.gs', Referer: 'https://y2mate.gs/' };
  let downloadURL = '';
  let progressURL = '';
  let title = '';
  let geo = false;

  const authUrl = `https://eta.${endpointHost}/api/v1/auth?api_key=${encodeURIComponent(apiKey)}&_=${Date.now()}`;
  if (!isSafePublicUrl(authUrl)) return { reason: 'unsafe_endpoint' };
  const authRes = await fetch(authUrl, { headers: apiHeaders, signal: abortAfter(5500, signal) });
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
        const baseConv = initJson.convertURL.split('&v=')[0];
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
    const intJson = await intRes.json().catch(() => null);
    if (intRes.ok && intJson && !intJson.error) {
      downloadURL = intJson.downloadURL || '';
      progressURL = intJson.progressURL || '';
      title = typeof intJson.title === 'string' ? intJson.title : '';
    }
  }

  if (!downloadURL) {
    return { reason: authRes.status === 429 ? 'rate_limited' : 'challenge_detected', needsPlaywright: true };
  }

  if (progressURL && isSafePublicUrl(progressURL) && !geo) {
    for (let i = 0; i < 4; i++) {
      if (signal.aborted) break;
      const pj = await (await fetch(`${progressURL}&_=${Date.now()}`, { headers: apiHeaders, signal: abortAfter(4000, signal) }).catch(() => null))?.json().catch(() => null);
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
      headers: { Referer: 'https://y2mate.gs/', Origin: 'https://y2mate.gs' },
    },
  };
}

async function scrapeMp3ConvertHttp(id, _q, signal) {
  const pageRes = await fetch('https://mp3convert.org/', {
    headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' },
    signal: abortAfter(6000, signal),
  });
  const html = await pageRes.text();
  if (!pageRes.ok) {
    return { reason: isBotChallengeText(pageRes.status, html) ? 'challenge_detected' : `http_${pageRes.status}`, needsPlaywright: true };
  }

  const cookie = extractSetCookies(pageRes);
  const hToken = html.match(/\bvar\s+h\s*=\s*["']([a-f0-9]+)["']/i)?.[1] || '';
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

  return { reason: 'challenge_detected', needsPlaywright: true };
}

async function scrapeYoutubeMp3FreeHttp(id, _q, signal) {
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
    return { reason: isBotChallengeText(res.status, text) ? 'challenge_detected' : `http_${res.status}`, needsPlaywright: true };
  }

  let data = null;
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
  const candidates = [];

  if (typeof data.mp3 === 'string' && data.mp3.trim()) {
    const rel = data.mp3.trim().replace(/^\/+/, '');
    candidates.push(`https://youtubemp3free.com/${rel}`);
    candidates.push(`https://sern.info/${rel}`);
  }
  if (typeof data.slug === 'string' && data.slug.trim()) {
    const slugUrl = `https://sern.info/${data.slug.trim().replace(/^\/+/, '').replace(/\/{2,}/g, '/')}`;
    if (isSafePublicUrl(slugUrl)) {
      const pr = await fetch(slugUrl, {
        headers: { 'User-Agent': UA, Referer: 'https://youtubemp3free.com/en/', ...(cookie ? { Cookie: cookie } : {}) },
        signal: abortAfter(6000, signal),
      }).catch(() => null);
      if (pr?.ok) {
        const ph = await pr.text();
        for (const m of ph.matchAll(/href=["'](https?:\/\/[^"']+\.mp3(?:\?[^"']*)?)["']/gi)) {
          if (isSafePublicUrl(m[1])) candidates.push(m[1]);
        }
      }
    }
  }

  for (const url of candidates) {
    if (!isSafePublicUrl(url)) continue;
    const probe = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': UA, Referer: 'https://youtubemp3free.com/en/', ...(cookie ? { Cookie: cookie } : {}) },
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
          headers: { Referer: 'https://youtubemp3free.com/en/', ...(cookie ? { Cookie: cookie } : {}) },
        },
      };
    }
  }

  return { reason: 'js_required', needsPlaywright: true };
}

async function runSingleSiteHttp(site, id, q, signal) {
  try {
    if (site === 'y2mate.gs') return await scrapeY2MateHttp(id, q, signal);
    if (site === 'mp3convert.org') return await scrapeMp3ConvertHttp(id, q, signal);
    return await scrapeYoutubeMp3FreeHttp(id, q, signal);
  } catch (err) {
    if (err?.name === 'AbortError' && signal.aborted) throw err;
    return { reason: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'network_error', needsPlaywright: true };
  }
}

export async function raceConverterSitesHttpToFile(id, q, outRawPath, signal, budgetMs = 15_000) {
  const attempts = [];
  const cached = cacheGet(id, q);
  if (cached) {
    const tmpPath = `${outRawPath}.cache`;
    const dl = await downloadConverterToFile(cached, tmpPath, abortAfter(budgetMs, signal));
    if (dl.ok) {
      attempts.push({ provider: cached.provider, ok: true, mode: cached.mode, reason: 'cache', ms: 0 });
      return { winner: { result: cached, filePath: tmpPath, size: dl.size }, attempts, needsPlaywright: false };
    }
    try { if (existsSync(tmpPath)) unlinkSync(tmpPath); } catch {}
    invalidateWorkerConverterCache(id);
  }

  const active = CONVERTER_SITES.filter((s) => !isSiteCooling(s));
  const candidates = active.length > 0 ? active : CONVERTER_SITES;
  const racerCtls = new Map();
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
      candidates.map(async (site, idx) => {
        const ctl = racerCtls.get(site);
        const t0 = Date.now();
        const out = await runSingleSiteHttp(site, id, q, ctl.signal);
        const ms = Date.now() - t0;

        if (!out.result) {
          if (out.needsPlaywright) needsPlaywright = true;
          markSiteBad(site, out.reason, ms, 'http');
          attempts.push({ provider: site, ok: false, mode: 'http', needsPlaywright: !!out.needsPlaywright, reason: out.reason, ms });
          throw new Error(out.reason);
        }

        const filePath = `${outRawPath}.http${idx}`;
        const dl = await downloadConverterToFile(out.result, filePath, ctl.signal);
        if (!dl.ok) {
          try { if (existsSync(filePath)) unlinkSync(filePath); } catch {}
          needsPlaywright = true;
          markSiteBad(site, dl.error || 'cdn_failed', ms, 'http');
          attempts.push({ provider: site, ok: false, mode: 'http', needsPlaywright: true, reason: dl.error || 'cdn_failed', ms });
          throw new Error(dl.error || 'cdn_failed');
        }

        markSiteOk(site, ms, 'http');
        cacheSet(id, q, out.result);
        attempts.push({ provider: site, ok: true, mode: 'http', ms });
        for (const [otherSite, otherCtl] of racerCtls.entries()) {
          if (otherSite !== site) otherCtl.abort();
        }
        return { result: out.result, filePath, size: dl.size };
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

/* ---------- Stage 2: Playwright "Extreme Render" Pooled Fallback ---------- */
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
    }, 10_000);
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
      const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() || undefined;
      const browser = await chromium.launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--disable-blink-features=AutomationControlled',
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
];

async function prepareIsolatedPage(browser) {
  const context = await browser.newContext({
    userAgent: UA,
    acceptDownloads: true,
    viewport: { width: 1280, height: 800 },
    locale: 'en-US',
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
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
    if ((type === 'image' || type === 'font' || type === 'media') && !url.includes('turnstile')) {
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  return { context, page };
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

async function contextCookiesHeader(context, targetUrl) {
  try {
    const cookies = await context.cookies([targetUrl]);
    return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  } catch {
    return '';
  }
}

async function renderY2MatePlaywright(browser, id, destPath, signal) {
  const { context, page } = await prepareIsolatedPage(browser);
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

    await page.goto('https://y2mate.gs/', { waitUntil: 'domcontentloaded', timeout: 15_000 });
    await page.fill('#link', `https://www.youtube.com/watch?v=${id}`, { timeout: 5000 });
    await page.locator('.form__formats button:has-text("MP3")').click({ timeout: 4000 }).catch(() => {});

    const downloadPromise = page.waitForEvent('download', { timeout: 22_000 }).catch(() => null);
    await page.click('form button[type="submit"]', { timeout: 5000 });

    const dlBtn = page.locator('.form__actions--download button.download:not([disabled])');
    await dlBtn.waitFor({ state: 'visible', timeout: 18_000 }).catch(() => {});

    if (await dlBtn.isVisible().catch(() => false)) {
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

async function renderMp3ConvertPlaywright(browser, id, destPath, signal) {
  const { context, page } = await prepareIsolatedPage(browser);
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

    await page.goto('https://mp3convert.org/', { waitUntil: 'domcontentloaded', timeout: 15_000 });
    await page.fill('#input', `https://www.youtube.com/watch?v=${id}`, { timeout: 5000 });
    await page.click('#submit', { timeout: 5000 });

    const linkLoc = page.locator('#result a[href*="http"]').first();
    await linkLoc.waitFor({ state: 'visible', timeout: 22_000 }).catch(() => {});

    const href = (await linkLoc.getAttribute('href').catch(() => '')) || interceptedUrl;
    if (href && isSafePublicUrl(href)) {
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

async function renderYoutubeMp3FreePlaywright(browser, id, destPath, signal) {
  const { context, page } = await prepareIsolatedPage(browser);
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

    await page.goto('https://youtubemp3free.com/en/', { waitUntil: 'domcontentloaded', timeout: 15_000 });
    await page.fill('#link', `https://www.youtube.com/watch?v=${id}`, { timeout: 5000 });

    const dlPromise = page.waitForEvent('download', { timeout: 22_000 }).catch(() => null);
    await page.click('#btn-convert', { timeout: 5000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 12_000 }).catch(() => {});

    const anchor = page.locator('a[href*=".mp3"], a[download]').first();
    await anchor.waitFor({ state: 'visible', timeout: 12_000 }).catch(() => {});

    const href = await anchor.getAttribute('href').catch(() => '');
    if (href) {
      const abs = new URL(href, page.url()).toString();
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

export async function raceConverterSitesPlaywrightToFile(id, q, outRawPath, signal, budgetMs = 26_000) {
  const attempts = [];
  const gotSlot = await acquireRenderSlot(signal);
  if (!gotSlot) {
    return { attempts: [{ provider: 'y2mate.gs', ok: false, mode: 'playwright', reason: 'render_pool_busy', ms: 0 }] };
  }

  try {
    const browser = await getPlaywrightBrowser();
    if (!browser) {
      return { attempts: [{ provider: 'y2mate.gs', ok: false, mode: 'playwright', reason: 'playwright_unavailable', ms: 0 }] };
    }

    const racerCtls = new Map();
    for (const s of CONVERTER_SITES) racerCtls.set(s, new AbortController());
    const onParentAbort = () => {
      for (const ctl of racerCtls.values()) ctl.abort();
    };
    signal?.addEventListener('abort', onParentAbort, { once: true });
    const budgetTimer = setTimeout(() => {
      for (const ctl of racerCtls.values()) ctl.abort();
    }, budgetMs);

    try {
      const winner = await Promise.any(
        CONVERTER_SITES.map(async (site, idx) => {
          const ctl = racerCtls.get(site);
          const filePath = `${outRawPath}.pw${idx}`;
          const t0 = Date.now();
          const out =
            site === 'y2mate.gs'
              ? await renderY2MatePlaywright(browser, id, filePath, ctl.signal)
              : site === 'mp3convert.org'
                ? await renderMp3ConvertPlaywright(browser, id, filePath, ctl.signal)
                : await renderYoutubeMp3FreePlaywright(browser, id, filePath, ctl.signal);
          const ms = Date.now() - t0;

          if (!out.ok || !out.result) {
            try { if (existsSync(filePath)) unlinkSync(filePath); } catch {}
            markSiteBad(site, out.reason || 'render_failed', ms, 'playwright');
            attempts.push({ provider: site, ok: false, mode: 'playwright', reason: out.reason || 'render_failed', ms });
            throw new Error(out.reason || 'render_failed');
          }

          markSiteOk(site, ms, 'playwright');
          cacheSet(id, q, out.result);
          attempts.push({ provider: site, ok: true, mode: 'playwright', ms });
          for (const [otherSite, otherCtl] of racerCtls.entries()) {
            if (otherSite !== site) otherCtl.abort();
          }
          return { result: out.result, filePath, size: out.size };
        }),
      );
      return { winner, attempts };
    } catch {
      return { attempts };
    } finally {
      clearTimeout(budgetTimer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  } finally {
    releaseRenderSlot();
  }
}
