export type RapidProviderId =
  | 'youtube-mp36'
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
  'youtube-mp3-audio-video-downloader',
];

const HOST_MAP: Record<RapidProviderId, string> = {
  'youtube-mp36': 'youtube-mp36.p.rapidapi.com',
  'youtube-mp3-audio-video-downloader': 'youtube-mp3-audio-video-downloader.p.rapidapi.com',
};

/* ---------- key pools ----------
 * Each env var may hold ONE key or MANY keys separated by comma / space / newline.
 *   RAPIDAPI_KEY_1=keyA,keyB   -> youtube-mp36 rotates between keyA and keyB
 * Provider 2 falls back to KEY_3 -> KEY_2 -> KEY (unchanged behaviour). */
function splitKeys(raw?: string): string[] {
  return (raw || '')
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

function getProviderKeys(id: RapidProviderId): string[] {
  const envs =
    id === 'youtube-mp36'
      ? [process.env.RAPIDAPI_KEY_1, process.env.RAPIDAPI_KEY]
      : [process.env.RAPIDAPI_KEY_3, process.env.RAPIDAPI_KEY_2, process.env.RAPIDAPI_KEY];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of envs) {
    for (const k of splitKeys(e)) {
      if (!seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }
  return out;
}

function getProviderKey(id: RapidProviderId): string {
  return getProviderKeys(id)[0] || '';
}

/* ---------- health: cooldowns so a dead key / provider is skipped, not hammered ---------- */
type Cool = { until: number; reason: string; strikes: number };
const keyCool = new Map<string, Cool>(); // `${provider}|${keyTail}`
const provCool = new Map<RapidProviderId, Cool>();
const keyTail = (k: string) => k.slice(-6);

function coolFor(reason: string, strikes: number): number {
  // quota / auth problems stay broken for a while, transient ones recover fast
  if (reason === 'not_subscribed_or_auth') return Math.min(30 * 60_000, 5 * 60_000 * strikes);
  if (reason === 'rate_limited') return Math.min(10 * 60_000, 45_000 * strikes);
  return Math.min(2 * 60_000, 8_000 * strikes);
}

function markKeyBad(p: RapidProviderId, key: string, reason: string) {
  const id = `${p}|${keyTail(key)}`;
  const prev = keyCool.get(id);
  const strikes = Math.min(8, (prev && prev.until > Date.now() - 60_000 ? prev.strikes : 0) + 1);
  keyCool.set(id, { until: Date.now() + coolFor(reason, strikes), reason, strikes });
}

function markKeyOk(p: RapidProviderId, key: string) {
  keyCool.delete(`${p}|${keyTail(key)}`);
  provCool.delete(p);
}

function keyIsCool(p: RapidProviderId, key: string): boolean {
  const c = keyCool.get(`${p}|${keyTail(key)}`);
  return !!c && c.until > Date.now();
}

function markProviderBad(p: RapidProviderId, reason: string) {
  const prev = provCool.get(p);
  const strikes = Math.min(6, (prev && prev.until > Date.now() - 60_000 ? prev.strikes : 0) + 1);
  provCool.set(p, { until: Date.now() + Math.min(90_000, 6_000 * strikes), reason, strikes });
}

function providerIsCool(p: RapidProviderId): boolean {
  const c = provCool.get(p);
  return !!c && c.until > Date.now();
}

/** Diagnostics for /api/download/status */
export function getRapidHealth() {
  const now = Date.now();
  return getActiveRapidProviders().map((p) => ({
    provider: p,
    keys: getProviderKeys(p).length,
    keysCoolingDown: getProviderKeys(p).filter((k) => keyIsCool(p, k)).length,
    providerCooldownSec: Math.max(0, Math.round(((provCool.get(p)?.until || 0) - now) / 1000)),
    lastReason: provCool.get(p)?.reason || null,
  }));
}

/* ---------- result cache + in-flight de-dupe (saves free-tier quota, makes retries instant) ---------- */
const RESULT_TTL_MS = 12 * 60_000;
const resultCache = new Map<string, { at: number; result: RapidAudioResult }>();
const inflight = new Map<string, Promise<{ result?: RapidAudioResult; attempts: RapidAttempt[] }>>();

export function invalidateRapidCache(id: string) {
  for (const k of Array.from(resultCache.keys())) if (k.startsWith(`${id}|`)) resultCache.delete(k);
}

function cacheGet(id: string, q: string): RapidAudioResult | null {
  const hit = resultCache.get(`${id}|${q}`) || resultCache.get(`${id}|*`);
  if (!hit) return null;
  if (Date.now() - hit.at > RESULT_TTL_MS) {
    resultCache.delete(`${id}|${q}`);
    return null;
  }
  return hit.result;
}

function cacheSet(id: string, q: string, result: RapidAudioResult) {
  if (resultCache.size > 300) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
  resultCache.set(`${id}|${q}`, { at: Date.now(), result });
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
  return order.filter((p) => getProviderKeys(p).length > 0);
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
  const t = AbortSignal.timeout(Math.max(500, ms));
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

const left = (deadline: number) => Math.max(0, deadline - Date.now());

type Raw = { ok: boolean; status: number; data?: any; text?: string; reason?: string };

async function fetchRapidOnce(
  url: string,
  host: string,
  key: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Raw> {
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
      const msg = (data?.message || data?.error || text || '').toString().slice(0, 140);
      const low = msg.toLowerCase();
      const reason =
        r.status === 401 || r.status === 403
          ? 'not_subscribed_or_auth'
          : r.status === 429 || low.includes('quota') || low.includes('rate limit')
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

/** One quick retry for blips (network error / timeout / 5xx). Auth + quota errors are NOT retried. */
async function fetchRapid(
  url: string,
  host: string,
  key: string,
  timeoutMs: number,
  deadline: number,
  signal?: AbortSignal,
): Promise<Raw> {
  let res = await fetchRapidOnce(url, host, key, Math.min(timeoutMs, left(deadline)), signal);
  const blip = !res.ok && (res.status === 0 || res.status >= 500);
  if (blip && left(deadline) > 3500) {
    await sleep(500 + Math.floor(Math.random() * 400), signal);
    res = await fetchRapidOnce(url, host, key, Math.min(timeoutMs, left(deadline)), signal);
  }
  return res;
}

type Out = { result?: RapidAudioResult; reason?: string };

const isHardKeyFailure = (reason?: string) => reason === 'not_subscribed_or_auth' || reason === 'rate_limited';

function pickLink(d: any, rawText?: string): { url: string; ext: RapidAudioResult['ext'] } | null {
  const direct = extractDirectLink(d) || extractDirectLink(rawText);
  if (direct) {
    const low = direct.toLowerCase().split('?')[0];
    const ext: RapidAudioResult['ext'] = low.endsWith('.m4a') || low.endsWith('.mp4') ? 'm4a' : low.endsWith('.webm') ? 'webm' : 'mp3';
    return { url: direct, ext };
  }
  const coll = extractAudioFromCollections(d);
  return coll ? { url: coll.url, ext: coll.ext } : null;
}

// 1. niketagup / youtube-mp36 -> "Get MP3"
async function queryYoutubeMp36(id: string, key: string, deadline: number, signal?: AbortSignal): Promise<Out> {
  const host = HOST_MAP['youtube-mp36'];
  const url = `https://${host}/dl?id=${encodeURIComponent(id)}`;
  const waits = [1200, 1500, 2000, 2200, 2500, 3000];

  for (let i = 0; i <= waits.length; i++) {
    if (left(deadline) < 1500) return { reason: 'budget_exhausted' };
    const res = await fetchRapid(url, host, key, 10000, deadline, signal);
    if (!res.ok) return { reason: res.reason };
    const d = res.data;
    const status = String(d?.status || '').toLowerCase();
    const picked = pickLink(d, res.text);
    if ((status === 'ok' || status === 'success' || !status) && picked) {
      return {
        result: {
          provider: 'youtube-mp36',
          host,
          url: picked.url,
          ext: picked.ext,
          title: typeof d?.title === 'string' ? d.title : undefined,
          durationSec: parseDurationSec(d?.duration || d?.lengthSeconds),
        },
      };
    }
    if ((status === 'processing' || status === 'queued') && i < waits.length) {
      await sleep(Math.min(waits[i], Math.max(300, left(deadline) - 1200)), signal);
      continue;
    }
    return { reason: d?.msg || d?.message || status || 'no_link' };
  }
  return { reason: 'processing_timeout' };
}

function nikzeferisTiers(q: string): string[] {
  if (q === '128') return ['low', 'medium'];
  if (q === '320') return ['high', 'medium', 'low'];
  return ['medium', 'high', 'low'];
}

// 2. nikzeferis / youtube-mp3-audio-video-downloader -> "Get Direct URL For Download MP3 file"
async function queryNikzeferisDownloader(
  id: string,
  q: string,
  key: string,
  deadline: number,
  signal?: AbortSignal,
): Promise<Out> {
  const host = HOST_MAP['youtube-mp3-audio-video-downloader'];
  let lastReason = 'no_link';

  for (const qualityTier of nikzeferisTiers(q)) {
    const url = `https://${host}/get_mp3_download_link/${encodeURIComponent(id)}?quality=${encodeURIComponent(qualityTier)}&wait_until_the_file_is_ready=true`;
    const waits = [1600, 2200, 2800];
    for (let i = 0; i <= waits.length; i++) {
      if (left(deadline) < 2500) return { reason: lastReason === 'no_link' ? 'budget_exhausted' : lastReason };
      const res = await fetchRapid(url, host, key, 22000, deadline, signal);
      if (!res.ok) {
        lastReason = res.reason || 'failed';
        if (res.status === 400 || res.status === 404) break; // this tier unavailable -> next tier
        return { reason: lastReason };
      }

      const d = res.data?.data || res.data;
      const status = String(d?.status || res.data?.status || '').toLowerCase();
      const picked = pickLink(d, res.text) || pickLink(res.data);
      if (picked) {
        return {
          result: {
            provider: 'youtube-mp3-audio-video-downloader',
            host,
            url: picked.url,
            ext: picked.ext,
            title: typeof d?.title === 'string' ? d.title : undefined,
            durationSec: parseDurationSec(d?.duration_seconds || d?.duration || d?.lengthSeconds || d?.length_seconds),
          },
        };
      }
      if ((status === 'processing' || status === 'queued' || d?.ready === false) && i < waits.length) {
        await sleep(Math.min(waits[i], Math.max(300, left(deadline) - 2000)), signal);
        continue;
      }
      lastReason = d?.message || d?.msg || d?.error || res.data?.message || status || 'no_link';
      break;
    }
  }
  return { reason: lastReason };
}

/* round-robin start so several keys share the load evenly */
const rr = new Map<RapidProviderId, number>();

async function queryProviderWithKeys(
  p: RapidProviderId,
  id: string,
  q: string,
  deadline: number,
  signal: AbortSignal | undefined,
  ignoreCooldown: boolean,
): Promise<Out> {
  const all = getProviderKeys(p);
  if (!all.length) return { reason: 'no_key' };

  const start = (rr.get(p) || 0) % all.length;
  rr.set(p, start + 1);
  const rotated = [...all.slice(start), ...all.slice(0, start)];
  const usable = ignoreCooldown ? rotated : rotated.filter((k) => !keyIsCool(p, k));
  if (!usable.length) {
    const c = [...keyCool.entries()].find(([k]) => k.startsWith(`${p}|`))?.[1];
    return { reason: `cooldown:${c?.reason || 'keys_unavailable'}` };
  }

  let last: Out = { reason: 'failed' };
  for (const key of usable) {
    if (left(deadline) < 1500) return { reason: last.reason || 'budget_exhausted' };
    const out =
      p === 'youtube-mp36'
        ? await queryYoutubeMp36(id, key, deadline, signal)
        : await queryNikzeferisDownloader(id, q, key, deadline, signal);
    if (out.result) {
      markKeyOk(p, key);
      return out;
    }
    last = out;
    if (isHardKeyFailure(out.reason)) {
      markKeyBad(p, key, out.reason!); // try the next key of this provider
      continue;
    }
    break; // transient / "no link" failures: another key will not help
  }
  return last;
}

/* share one upstream call between simultaneous requests for the same song */
const provInflight = new Map<string, Promise<Out>>();

function raceAbort<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

function runProvider(p: RapidProviderId, id: string, q: string, budgetMs: number, signal: AbortSignal | undefined, force: boolean) {
  const k = `${p}|${id}|${q}|${force ? 1 : 0}`;
  let pr = provInflight.get(k);
  if (!pr) {
    const deadline = Date.now() + budgetMs;
    pr = queryProviderWithKeys(p, id, q, deadline, undefined, force).finally(() => provInflight.delete(k));
    provInflight.set(k, pr);
  }
  return raceAbort(pr, signal);
}

const durationOk = (got: number | undefined, expected: number) => {
  if (!expected || !got) return true;
  const tol = Math.max(20, Math.round(expected * 0.12));
  return Math.abs(got - expected) <= tol;
};

export async function* iterRapidApiCandidates(
  id: string,
  q: string,
  expectedDurSec = 0,
  signal?: AbortSignal,
  budgetMs = 38_000,
): AsyncGenerator<{ result?: RapidAudioResult; attempt: RapidAttempt }> {
  const providers = getActiveRapidProviders();
  if (!providers.length) return;
  const startedAt = Date.now();

  // 0) instant answer from cache (consumer calls invalidateRapidCache(id) if the CDN link turns out dead)
  const cached = cacheGet(id, q);
  if (cached && durationOk(cached.durationSec, expectedDurSec)) {
    yield {
      result: cached,
      attempt: { provider: cached.provider, host: cached.host, ok: true, reason: 'cache', ms: 0 },
    };
  }

  // 1) providers that are not cooling down, in priority order; cooling ones go last as a final resort
  const ready = providers.filter((p) => !providerIsCool(p));
  const cooling = providers.filter((p) => providerIsCool(p));
  const order = [...ready, ...cooling];
  let anyTried = false;

  for (let pass = 0; pass < 2; pass++) {
    const force = pass === 1; // 2nd pass ignores key cooldowns, only if nothing could even be attempted
    if (force && anyTried) break;

    for (const p of order) {
      if (signal?.aborted) return;
      const remaining = budgetMs - (Date.now() - startedAt);
      if (remaining < 2500) return;
      const host = HOST_MAP[p];
      const t0 = Date.now();
      // never let one provider eat the whole budget: leave room for the next one
      const perProvider = p === order[order.length - 1] ? remaining : Math.max(9000, Math.round(remaining * 0.62));
      const out = await runProvider(p, id, q, perProvider, signal, force);
      const ms = Date.now() - t0;
      const coolSkip = out.reason?.startsWith('cooldown:');
      if (!coolSkip) anyTried = true;

      if (out.result) {
        if (!durationOk(out.result.durationSec, expectedDurSec)) {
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
        cacheSet(id, q, out.result);
        yield { result: out.result, attempt: { provider: p, host, ok: true, ms } };
      } else {
        if (!coolSkip && !isHardKeyFailure(out.reason) && out.reason !== 'budget_exhausted') {
          markProviderBad(p, out.reason || 'failed');
        }
        yield { attempt: { provider: p, host, ok: false, reason: out.reason || 'failed', ms } };
      }
    }
  }
}
