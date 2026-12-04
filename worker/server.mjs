import express from 'express';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync, unlinkSync, writeFileSync, readdirSync } from 'node:fs';
import { readFile, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const SECRET = (process.env.MP3_WORKER_SECRET || '').trim();
const rawMain = (process.env.MAIN_APP_URL || 'https://vibe-hai.vercel.app').trim();
const MAIN_SITES = rawMain
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => (/^https?:\/\//i.test(s) ? s.replace(/\/+$/, '') : `https://${s.replace(/\/+$/, '')}`));
const MAIN_SITE = MAIN_SITES[0] || 'https://vibe-hai.vercel.app';

const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);
const MAX_JOBS = Math.max(1, Math.min(8, Number(process.env.MAX_JOBS || 2) || 2));
const FALLBACK_ALLOWED = process.env.FALLBACK_ALLOWED !== '0';
const JOB_QUEUE_WAIT_MS = 25000;
const STREAM_TTL_MS = 20 * 60 * 1000;

// RapidAPI YouTube-to-MP3 Priority Chain (1st priority when keys are set: 1 primary + 2 fallbacks)
const RAPID_ORDER = ['youtube-mp36', 'youtube-mp3-2025', 'youtube-mp3-audio-video-downloader'];
const RAPID_KEY_ENV = {
  'youtube-mp36': 'RAPIDAPI_KEY_1',
  'youtube-mp3-2025': 'RAPIDAPI_KEY_2',
  'youtube-mp3-audio-video-downloader': 'RAPIDAPI_KEY_3',
};
const RAPID_HOST = {
  'youtube-mp36': 'youtube-mp36.p.rapidapi.com',
  'youtube-mp3-2025': 'youtube-mp3-2025.p.rapidapi.com',
  'youtube-mp3-audio-video-downloader': 'youtube-mp3-audio-video-downloader.p.rapidapi.com',
};
function getRapidKey(id) {
  return (process.env[RAPID_KEY_ENV[id]] || process.env.RAPIDAPI_KEY || '').trim();
}
function getActiveRapidProviders() {
  const raw = (process.env.RAPIDAPI_PROVIDERS || '').trim();
  const list = raw
    ? raw.split(',').map((s) => s.trim()).filter((s) => s in RAPID_HOST)
    : RAPID_ORDER;
  const order = list.length > 0 ? list : RAPID_ORDER;
  return order.filter((p) => Boolean(getRapidKey(p)));
}

// Telemetry state for /health & diagnostics
let ytdlpVersion = 'unknown';
let lastYtdlpUpdate = 0;
let updatingYtdlp = false;
let lastOk = null;
let lastError = null;

// Concurrency queue gate for MP3 transcodes
let activeJobs = 0;
const waitQueue = [];

function acquireJob(signal) {
  if (activeJobs < MAX_JOBS) {
    activeJobs++;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const entry = {
      resolved: false,
      timer: null,
      cleanup: null,
      resolve: (ok) => {
        if (entry.resolved) return;
        entry.resolved = true;
        if (entry.timer) clearTimeout(entry.timer);
        if (entry.cleanup) entry.cleanup();
        resolve(ok);
      },
    };
    entry.timer = setTimeout(() => {
      const idx = waitQueue.indexOf(entry);
      if (idx >= 0) waitQueue.splice(idx, 1);
      entry.resolve(false);
    }, JOB_QUEUE_WAIT_MS);

    if (signal) {
      const onAbort = () => {
        const idx = waitQueue.indexOf(entry);
        if (idx >= 0) waitQueue.splice(idx, 1);
        entry.resolve(false);
      };
      if (signal.aborted) {
        clearTimeout(entry.timer);
        resolve(false);
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      entry.cleanup = () => signal.removeEventListener('abort', onAbort);
    }
    waitQueue.push(entry);
  });
}

function releaseJob() {
  while (waitQueue.length > 0) {
    const next = waitQueue.shift();
    if (next && !next.resolved) {
      // keep activeJobs count unchanged while transferring slot to next waiter
      next.resolve(true);
      return;
    }
  }
  activeJobs = Math.max(0, activeJobs - 1);
}

// Managed local bgutil PO Token HTTP server (127.0.0.1:4416) bundled in Docker
const POT_ENTRY = '/opt/bgutil-pot/build/main.js';
const POT_URL = 'http://127.0.0.1:4416';
let potProc = null;
let potReady = false;
let shuttingDown = false;

function startPotServer() {
  if (shuttingDown || !existsSync(POT_ENTRY)) return;
  try {
    potProc = spawn(process.execPath, [POT_ENTRY, '--host', '127.0.0.1', '--port', '4416'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    potReady = true;
    potProc.stdout.on('data', (d) => {
      const s = d.toString().trim();
      if (s) console.log(`[pot] ${s}`);
    });
    potProc.stderr.on('data', (d) => {
      const s = d.toString().trim();
      if (s) console.warn(`[pot] ${s}`);
    });
    potProc.on('exit', (code) => {
      potReady = false;
      potProc = null;
      if (!shuttingDown) {
        console.warn(`[pot] exited (${code}), restarting in 3s...`);
        setTimeout(startPotServer, 3000);
      }
    });
  } catch (err) {
    potReady = false;
    console.warn('[pot] failed to start:', err?.message || err);
  }
}

startPotServer();

function execCapture(bin, args, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { p.kill('SIGKILL'); } catch {}
      resolve({ code: -1, stdout, stderr: stderr + '\nTimed out', timedOut: true });
    }, timeoutMs);
    p.stdout.on('data', (d) => { stdout = (stdout + d.toString()).slice(-16384); });
    p.stderr.on('data', (d) => { stderr = (stderr + d.toString()).slice(-8192); });
    p.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err?.message || String(err), timedOut: false });
    });
    p.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut: false });
    });
  });
}

async function refreshYtdlpVersion() {
  const r = await execCapture('yt-dlp', ['--version'], 5000);
  if (r.code === 0 && r.stdout.trim()) {
    ytdlpVersion = r.stdout.trim().split('\n')[0].trim();
  }
  return ytdlpVersion;
}

async function runYtdlpSelfUpdate() {
  if (updatingYtdlp) return { ok: false, before: ytdlpVersion, after: ytdlpVersion, output: 'Update already running' };
  updatingYtdlp = true;
  const before = ytdlpVersion;
  try {
    const r = await execCapture('yt-dlp', ['-U'], 60000);
    lastYtdlpUpdate = Date.now();
    const after = await refreshYtdlpVersion();
    const out = `${r.stdout}\n${r.stderr}`.trim().slice(0, 800);
    console.log(`[worker] yt-dlp update checked (code=${r.code}): ${before} -> ${after}`);
    return { ok: r.code === 0, before, after, output: out };
  } finally {
    updatingYtdlp = false;
  }
}

refreshYtdlpVersion().then((v) => {
  console.log(`[worker] yt-dlp version: ${v} | MAX_JOBS=${MAX_JOBS} | FALLBACK_ALLOWED=${FALLBACK_ALLOWED}`);
});

const updateInterval = setInterval(() => {
  runYtdlpSelfUpdate().catch(() => {});
}, 12 * 60 * 60 * 1000);
updateInterval.unref?.();

const shutdown = () => {
  shuttingDown = true;
  if (potProc) {
    try { potProc.kill('SIGTERM'); } catch {}
  }
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Optional YouTube cookies support (Netscape format, either raw text or base64) for datacenter IPs
let cookiesPath = '';
try {
  const raw = process.env.YTDLP_COOKIES?.trim();
  const b64 = process.env.YTDLP_COOKIES_B64?.trim();
  const content = raw || (b64 ? Buffer.from(b64, 'base64').toString('utf8') : '');
  if (content) {
    cookiesPath = join(tmpdir(), 'vh-yt-cookies.txt');
    writeFileSync(cookiesPath, content, 'utf8');
    console.log('[worker] Loaded YouTube cookies file for yt-dlp');
  }
} catch (err) {
  console.warn('[worker] Could not load YTDLP_COOKIES:', err?.message || err);
}

// CORS middleware allowing main web origin(s) and native/empty-origin clients
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowLocal = origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (MAIN_SITES.includes(origin.replace(/\/+$/, '')) || allowLocal) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', MAIN_SITE);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Disposition, X-Source, X-Matched-Title, X-Download-Mode, X-Audio-Format, Content-Length, Content-Range, Accept-Ranges',
  );
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

// Pure-JS DES-ECB decryption for JioSaavn opt-in fallback
const IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
const FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
const E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
const P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
const PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
const PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
const SH = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
const S = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
];
const perm = (bits, tbl) => tbl.map((i) => bits[i - 1]);
const b2b = (buf) => { const o = []; for (const v of buf) for (let i = 7; i >= 0; i--) o.push((v >> i) & 1); return o; };
const b2u = (bits) => { const o = new Uint8Array(bits.length >> 3); for (let i = 0; i < o.length; i++) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j]; o[i] = v; } return o; };
function subkeys(key) {
  const k = perm(b2b(Buffer.from(key, 'utf8')), PC1);
  let c = k.slice(0, 28), d = k.slice(28);
  const out = [];
  for (let r = 0; r < 16; r++) { c = c.slice(SH[r]).concat(c.slice(0, SH[r])); d = d.slice(SH[r]).concat(d.slice(0, SH[r])); out.push(perm(c.concat(d), PC2)); }
  return out;
}
function feistel(r, sk) {
  const er = perm(r, E), x = er.map((b, i) => b ^ sk[i]), o = [];
  for (let i = 0; i < 8; i++) { const c = x.slice(i * 6, i * 6 + 6); const v = S[i][((c[0] << 1) | c[5]) * 16 + ((c[1] << 3) | (c[2] << 2) | (c[3] << 1) | c[4])]; for (let b = 3; b >= 0; b--) o.push((v >> b) & 1); }
  return perm(o, P);
}
function decryptDesEcb(b64, keyStr = '38346591') {
  const raw = Buffer.from(b64, 'base64'), sks = subkeys(keyStr).reverse(), out = new Uint8Array(raw.length);
  for (let i = 0; i + 8 <= raw.length; i += 8) {
    const b = perm(b2b(raw.subarray(i, i + 8)), IP); let l = b.slice(0, 32), r = b.slice(32);
    for (let round = 0; round < 16; round++) { const f = feistel(r, sks[round]); const nr = l.map((v, j) => v ^ f[j]); l = r; r = nr; }
    out.set(b2u(perm(r.concat(l), FP)), i);
  }
  const pad = out[out.length - 1];
  return Buffer.from(pad >= 1 && pad <= 8 ? out.subarray(0, out.length - pad) : out).toString('utf8');
}

const NOISE_WORDS = /\b(official|music|video|audio|lyrical|lyrics|full\s*song|song|4k|hd|uhd|mv|hd\s*video|remix|lofi|slowed|reverb)\b/gi;
const LABEL_NAMES = /^(yrf|t-series|sony music india|zee music company|tips official|saregama|speed records|eros now|vevo|shemaroo)$/i;
const VARIANT_RE = /\b(nightcore|karaoke|cover|8d|slowed|instrumental|ringtone|lofi|reverb|mashup|remix|bootleg|tribute|rehearsal|podcast)\b/i;

function cleanQuery(title, artist) {
  const parts = title.replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ').replace(/[|•·–—]+/g, ' | ').split('|')
    .map((p) => p.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const coreTitle = parts[0] || title.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const extra = parts[1] && parts[1].length <= 36 ? parts[1] : '';
  const cleanArtist = artist && !LABEL_NAMES.test(artist.trim()) ? artist.replace(/\s*-\s*Topic$/i, '').trim() : '';
  return { coreTitle, query: [coreTitle, extra || cleanArtist].filter(Boolean).join(' ').trim() || title, cleanArtist };
}

const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);

function scoreStrictFallback(candTitle, candArtist, candDurSec, expectedDur, coreTitle, cleanArtist, origText) {
  if (!expectedDur || expectedDur <= 0 || !candDurSec || candDurSec <= 0) return -1;
  if (Math.abs(candDurSec - expectedDur) > 6) return -1;

  const origLower = origText.toLowerCase();
  const candLower = `${candTitle} ${candArtist}`.toLowerCase();
  for (const tag of ['nightcore', 'karaoke', 'cover', '8d', 'slowed', 'instrumental', 'ringtone', 'lofi', 'reverb', 'mashup', 'remix', 'bootleg', 'tribute']) {
    const tagRe = new RegExp(`\\b${tag}\\b`, 'i');
    if (tagRe.test(candTitle) && !tagRe.test(origLower)) return -1;
  }

  const titleWords = words(coreTitle);
  if (!titleWords.length) return -1;
  const candTitleWords = words(candTitle);
  const candSet = new Set(candTitleWords);
  const matched = titleWords.filter((w) => candSet.has(w)).length;
  const ratio = matched / titleWords.length;
  if (ratio < 0.85 || candTitleWords.length > titleWords.length + 6) return -1;

  let artistMatched = false;
  if (cleanArtist) {
    const aWords = words(cleanArtist);
    if (aWords.length > 0) {
      artistMatched = aWords.some((w) => candLower.includes(w));
      if (!artistMatched) return -1;
    }
  }

  const durPenalty = Math.abs(candDurSec - expectedDur) * 0.03;
  return ratio + (artistMatched ? 0.5 : 0) - durPenalty;
}

async function queryJioSaavnStrict(searchTerm, coreTitle, cleanArtist, expectedDur, origText) {
  const sr = await fetch(`https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&ctx=web6dot0&n=8&q=${encodeURIComponent(searchTerm)}`, {
    signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!sr.ok) return null;
  const sj = await sr.json();
  const list = Array.isArray(sj?.results) ? sj.results : [];
  let best = null;
  let bestScore = -1;
  for (const item of list) {
    const dur = Number(item?.more_info?.duration || item?.duration || 0);
    const candTitle = String(item?.song || '');
    const candArtist = `${item?.primary_artists || ''} ${item?.singers || ''}`;
    const sc = scoreStrictFallback(candTitle, candArtist, dur, expectedDur, coreTitle, cleanArtist, origText);
    if (sc > bestScore) {
      bestScore = sc;
      best = item;
    }
  }
  return best?.id ? { id: String(best.id), title: String(best.song || '') } : null;
}

async function findJioSaavnStrict(title, artist, expectedDur, qKbps) {
  if (!title.trim() || !expectedDur || expectedDur <= 0) return null;
  const { coreTitle, query, cleanArtist } = cleanQuery(title, artist);
  const origText = `${title} ${artist}`;
  try {
    let hit = await queryJioSaavnStrict(query, coreTitle, cleanArtist, expectedDur, origText);
    if (!hit && coreTitle && coreTitle.toLowerCase() !== query.toLowerCase()) {
      hit = await queryJioSaavnStrict(coreTitle, coreTitle, cleanArtist, expectedDur, origText);
    }
    if (!hit) return null;
    const dr = await fetch(`https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&ctx=web6dot0&pids=${encodeURIComponent(hit.id)}`, {
      signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!dr.ok) return null;
    const song = (await dr.json())?.songs?.[0];
    if (!song?.encrypted_media_url) return null;
    const baseUrl = decryptDesEcb(song.encrypted_media_url);
    if (!baseUrl.startsWith('http')) return null;
    const suffix = Number(qKbps) >= 256 ? '_320.' : Number(qKbps) >= 160 ? '_160.' : '_96.';
    for (const u of [baseUrl.replace(/_\d+\./, suffix), baseUrl.replace(/_\d+\./, '_320.'), baseUrl]) {
      try {
        const hr = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
        if (hr.ok) return { url: u, source: 'jiosaavn', matchedTitle: hit.title };
      } catch {}
    }
    return { url: baseUrl, source: 'jiosaavn', matchedTitle: hit.title };
  } catch {
    return null;
  }
}

async function findAudiusStrict(title, artist, expectedDur) {
  if (!title.trim() || !expectedDur || expectedDur <= 0) return null;
  const { coreTitle, query, cleanArtist } = cleanQuery(title, artist);
  const origText = `${title} ${artist}`;
  try {
    const sr = await fetch(`https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=vibehai`, {
      signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' },
    });
    if (!sr.ok) return null;
    const list = (await sr.json())?.data;
    if (!Array.isArray(list)) return null;
    let best = null;
    let bestScore = -1;
    for (const item of list.slice(0, 10)) {
      if (!item?.id || item?.is_streamable === false) continue;
      const sc = scoreStrictFallback(
        String(item.title || ''),
        String(item.user?.name || item.user?.handle || ''),
        Number(item.duration || 0),
        expectedDur,
        coreTitle,
        cleanArtist,
        origText,
      );
      if (sc > bestScore) {
        bestScore = sc;
        best = item;
      }
    }
    if (!best?.id) return null;
    const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(String(best.id))}/stream?app_name=vibehai`;
    const hr = await fetch(streamUrl, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
    return hr.ok ? { url: streamUrl, source: 'audius', matchedTitle: String(best.title || '') } : null;
  } catch {
    return null;
  }
}

async function findHearThisStrict(title, artist, expectedDur) {
  if (!title.trim() || !expectedDur || expectedDur <= 0) return null;
  const { coreTitle, query, cleanArtist } = cleanQuery(title, artist);
  const origText = `${title} ${artist}`;
  try {
    const sr = await fetch(`https://api-v2.hearthis.at/search/?t=${encodeURIComponent(query)}&count=8`, {
      signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' },
    });
    if (!sr.ok) return null;
    const list = await sr.json();
    if (!Array.isArray(list)) return null;
    let best = null;
    let bestScore = -1;
    for (const item of list) {
      if (typeof item?.stream_url !== 'string' || !item.stream_url.startsWith('http')) continue;
      const sc = scoreStrictFallback(
        String(item.title || ''),
        String(item.user?.username || item.user?.permalink || ''),
        Number(item.duration || 0),
        expectedDur,
        coreTitle,
        cleanArtist,
        origText,
      );
      if (sc > bestScore) {
        bestScore = sc;
        best = item;
      }
    }
    if (!best?.stream_url) return null;
    const hr = await fetch(best.stream_url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
    return hr.ok ? { url: best.stream_url, source: 'hearthis', matchedTitle: String(best.title || '') } : null;
  } catch {
    return null;
  }
}

function classifyError(stderr) {
  const s = String(stderr || '');
  if (/sign in to confirm you.?re not a bot|confirm you are not a bot/i.test(s)) return 'bot_check';
  if (/sign in to confirm your age|age.?restricted|inappropriate for some users/i.test(s)) return 'age_restricted';
  if (/video unavailable|private video|this video has been removed|terminated|premieres in/i.test(s)) return 'unavailable';
  if (/http error 429|too many requests|rate.?limit/i.test(s)) return 'rate_limited';
  if (/requested format is not available|only images are available/i.test(s)) return 'format';
  if (/nsig|n challenge|signature extraction failed|javascript runtime/i.test(s)) return 'js_challenge';
  if (/timed out/i.test(s)) return 'timeout';
  return 'unknown';
}

function friendlyMessage(code) {
  switch (code) {
    case 'bot_check':
      return 'YouTube asked for a bot check on the server.';
    case 'age_restricted':
      return 'This song is age-restricted on YouTube.';
    case 'unavailable':
      return 'This video is unavailable or private.';
    case 'rate_limited':
      return 'YouTube slowed down our server temporarily. Retrying shortly...';
    case 'busy':
      return 'Server is busy converting other songs. Please wait a moment.';
    case 'timeout':
      return 'Conversion took too long. Try again.';
    case 'no_exact_match':
      return 'No exact duration-verified match was found on fallback sources.';
    case 'format':
    case 'js_challenge':
      return 'YouTube rejected audio extraction for this track.';
    default:
      return 'YouTube blocked this download.';
  }
}

function checkBearer(req) {
  if (!SECRET) return true;
  const auth = req.headers.authorization || '';
  const qSec = typeof req.query.secret === 'string' ? req.query.secret.trim() : '';
  return auth === `Bearer ${SECRET}` || qSec === SECRET;
}

function timingSafeHexEqual(aHex, bHex) {
  if (typeof aHex !== 'string' || typeof bHex !== 'string' || aHex.length !== bHex.length || aHex.length === 0) {
    return false;
  }
  try {
    const a = Buffer.from(aHex, 'hex');
    const b = Buffer.from(bHex, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function verifySignedTicket(payloadStr, sigHex, expRaw) {
  if (!SECRET) return { ok: true };
  const exp = Number(expRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(exp) || !sigHex) return { ok: false, reason: 'Missing ticket signature' };
  if (exp < nowSec) return { ok: false, reason: 'Download ticket expired' };
  if (exp - nowSec > 610) return { ok: false, reason: 'Ticket expiry too far in the future' };
  const expected = createHmac('sha256', SECRET).update(payloadStr).digest('hex');
  if (!timingSafeHexEqual(sigHex, expected)) return { ok: false, reason: 'Invalid ticket signature' };
  return { ok: true };
}

function safeName(title, artist, id) {
  const raw = artist ? `${artist} - ${title || id}` : title || id;
  return (
    raw
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || id
  );
}

function contentDisposition(filename) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

async function fetchCoverToFile(id, outPath) {
  for (const variant of ['hqdefault', 'mqdefault']) {
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${id}/${variant}.jpg`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 512) {
        writeFileSync(outPath, buf);
        return true;
      }
    } catch {}
  }
  return false;
}

function buildFfmpegToFileArgs(inputArg, outPath, q, title, artist, skipTags, coverPath) {
  const args = ['-loglevel', 'error', '-y', '-i', inputArg];
  const hasCover = !skipTags && coverPath && existsSync(coverPath);
  if (hasCover) {
    args.push('-i', coverPath, '-map', '0:a', '-map', '1:v');
  } else {
    args.push('-map', '0:a');
  }

  args.push('-c:a', 'libmp3lame', '-b:a', `${q}k`);

  if (hasCover) {
    args.push(
      '-c:v', 'mjpeg',
      '-vf', 'crop=min(iw\\,ih):min(iw\\,ih)',
      '-metadata:s:v', 'title=Album cover',
      '-metadata:s:v', 'comment=Cover (front)',
      '-disposition:v', 'attached_pic',
    );
  }

  if (skipTags) {
    args.push('-map_metadata', '-1', '-write_id3v1', '0', '-id3v2_version', '0');
  } else {
    args.push('-id3v2_version', '3');
    if (title) args.push('-metadata', `title=${title}`);
    if (artist) args.push('-metadata', `artist=${artist}`);
    args.push('-metadata', 'album=Vibe Hai');
  }

  args.push('-f', 'mp3', outPath);
  return args;
}

async function validateMp3File(filePath) {
  try {
    const st = await stat(filePath);
    if (st.size < 4096) return { ok: false, size: st.size, error: 'Output file too small' };
    const head = (await readFile(filePath)).subarray(0, 4);
    const isId3 = head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33;
    const isSync = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    if (!isId3 && !isSync) return { ok: false, size: st.size, error: 'Invalid MP3 header' };
    return { ok: true, size: st.size };
  } catch (err) {
    return { ok: false, size: 0, error: err?.message || 'Stat failed' };
  }
}

function runYtdlpStrategyToMp3File(target, outPath, coverPath, q, title, artist, skipTags, extraArgs, useCookies, timeoutMs, signal) {
  return new Promise((resolve) => {
    const args = [
      '-f', 'bestaudio[acodec=opus]/bestaudio/best',
      '--no-playlist',
      '--geo-bypass',
      '--force-ipv4',
      '--socket-timeout', '15',
      '--retries', '2',
      '--extractor-retries', '2',
      '-o', '-',
      ...extraArgs,
    ];
    if (cookiesPath && useCookies) args.push('--cookies', cookiesPath);
    args.push(target);

    const ytdlp = spawn('yt-dlp', args);
    const ffmpeg = spawn('ffmpeg', buildFfmpegToFileArgs('pipe:0', outPath, q, title, artist, skipTags, coverPath));

    let ytdlpErr = '';
    let ffErr = '';
    let settled = false;
    let rawAudioBytes = 0;

    const cleanup = () => {
      try { ytdlp.kill('SIGKILL'); } catch {}
      try { ffmpeg.kill('SIGKILL'); } catch {}
    };

    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const onAbort = () => {
      cleanup();
      done({ ok: false, aborted: true, code: 'aborted', error: 'Client closed' });
    };
    if (signal) {
      if (signal.aborted) {
        cleanup();
        return resolve({ ok: false, aborted: true, code: 'aborted', error: 'Client closed' });
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const watchdog = setTimeout(() => {
      cleanup();
      done({
        ok: false,
        code: 'timeout',
        error: `Timed out after ${Math.round(timeoutMs / 1000)}s`,
        rawAudioBytes,
      });
    }, timeoutMs);

    ytdlp.stderr.on('data', (c) => { ytdlpErr = (ytdlpErr + c.toString()).slice(-3000); });
    ffmpeg.stderr.on('data', (c) => { ffErr = (ffErr + c.toString()).slice(-2000); });

    ytdlp.stdout.on('data', (c) => {
      rawAudioBytes += c.length;
      if (!ffmpeg.stdin.destroyed && !ffmpeg.stdin.write(c)) ytdlp.stdout.pause();
    });
    ffmpeg.stdin.on('drain', () => { if (!ytdlp.stdout.destroyed) ytdlp.stdout.resume(); });
    ytdlp.stdout.on('end', () => { if (!ffmpeg.stdin.destroyed) ffmpeg.stdin.end(); });
    ffmpeg.stdin.on('error', () => {});

    let ytdlpExit = null;
    ytdlp.on('error', (e) => {
      cleanup();
      done({ ok: false, code: 'unknown', error: e.message });
    });
    ffmpeg.on('error', (e) => {
      cleanup();
      done({ ok: false, code: 'unknown', error: e.message });
    });
    ytdlp.on('close', (code) => { ytdlpExit = code; });
    ffmpeg.on('close', async (ffCode) => {
      if (settled) return;
      if (ffCode === 0 && (ytdlpExit === 0 || rawAudioBytes >= 4096)) {
        const v = await validateMp3File(outPath);
        if (v.ok) {
          return done({ ok: true, size: v.size, rawAudioBytes });
        }
      }
      const errMsg = (ytdlpErr || ffErr || `yt-dlp=${ytdlpExit} ffmpeg=${ffCode}`).trim().slice(0, 400);
      done({
        ok: false,
        code: classifyError(errMsg),
        error: errMsg,
        rawAudioBytes,
      });
    });
  });
}

function runUrlToMp3File(audioUrl, outPath, coverPath, q, title, artist, skipTags, timeoutMs, signal) {
  return new Promise((resolve) => {
    const ffmpeg = spawn('ffmpeg', buildFfmpegToFileArgs(audioUrl, outPath, q, title, artist, skipTags, coverPath));
    let ffErr = '';
    let settled = false;

    const cleanup = () => { try { ffmpeg.kill('SIGKILL'); } catch {} };
    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    const onAbort = () => {
      cleanup();
      done({ ok: false, aborted: true, code: 'aborted', error: 'Client closed' });
    };
    if (signal) {
      if (signal.aborted) {
        cleanup();
        return resolve({ ok: false, aborted: true, code: 'aborted', error: 'Client closed' });
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    const watchdog = setTimeout(() => {
      cleanup();
      done({ ok: false, code: 'timeout', error: `Fallback timed out after ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);

    ffmpeg.stderr.on('data', (c) => { ffErr = (ffErr + c.toString()).slice(-2000); });
    ffmpeg.on('error', (e) => done({ ok: false, code: 'unknown', error: e.message }));
    ffmpeg.on('close', async (code) => {
      if (settled) return;
      if (code === 0) {
        const v = await validateMp3File(outPath);
        if (v.ok) return done({ ok: true, size: v.size });
      }
      done({ ok: false, code: 'unknown', error: (ffErr || `ffmpeg exit ${code}`).trim().slice(0, 300) });
    });
  });
}

function parseRapidDurationSec(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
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

function extractRapidLink(data) {
  if (!data) return '';
  if (typeof data === 'string') {
    const s = data.trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }
  const cand =
    data.link || data.linkDownload || data.mp3_url || data.mp3Url || data.mp3 || data.m4a || data.dl ||
    data.download_url || data.downloadUrl || data.download || data.file || data.url ||
    data.data?.link || data.data?.linkDownload || data.data?.mp3_url || data.data?.download_url || data.data?.downloadUrl || data.data?.url ||
    data.result?.link || data.result?.url || '';
  return typeof cand === 'string' && /^https?:\/\//i.test(cand.trim()) ? cand.trim() : '';
}

function extractRapidAudioFromCollections(d) {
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
    .filter((f) => {
      const u = f?.url || f?.link || f?.downloadUrl;
      if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) return false;
      const mime = String(f?.mimeType || f?.type || f?.ext || f?.format || '').toLowerCase();
      if (mime.includes('video/') && !mime.includes('audio')) return false;
      return mime.includes('audio') || mime.includes('mp3') || mime.includes('m4a') || mime.includes('opus') || mime.includes('aac') || !!f?.audioQuality || !!f?.audioSampleRate || Array.isArray(d?.audios?.items) || Array.isArray(d?.audios);
    })
    .sort((a, b) => {
      const aStr = String(a?.ext || a?.mimeType || a?.format || '').toLowerCase();
      const bStr = String(b?.ext || b?.mimeType || b?.format || '').toLowerCase();
      const aMp3 = aStr.includes('mp3') ? 2 : (aStr.includes('m4a') || aStr.includes('mp4')) ? 1 : 0;
      const bMp3 = bStr.includes('mp3') ? 2 : (bStr.includes('m4a') || bStr.includes('mp4')) ? 1 : 0;
      if (aMp3 !== bMp3) return bMp3 - aMp3;
      const aBps = Number(a?.bitrate) || parseInt(String(a?.quality || '0'), 10) || 0;
      const bBps = Number(b?.bitrate) || parseInt(String(b?.quality || '0'), 10) || 0;
      return bBps - aBps;
    });
  const pick = valid[0];
  if (!pick) return null;
  const u = (pick.url || pick.link || pick.downloadUrl).trim();
  const mime = String(pick.ext || pick.mimeType || pick.format || '').toLowerCase();
  const ext = mime.includes('mp3') ? 'mp3' : (mime.includes('m4a') || mime.includes('mp4')) ? 'm4a' : mime.includes('webm') ? 'webm' : 'audio';
  return { url: u, ext };
}

function rapidSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchRapidJsonOrText(url, host, key, timeoutMs, signal) {
  try {
    const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    const r = await fetch(url, {
      method: 'GET',
      headers: {
        'X-RapidAPI-Key': key,
        'X-RapidAPI-Host': host,
        Accept: 'application/json, text/plain, */*',
      },
      signal: sig,
    });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    if (!r.ok) {
      const msg = (data?.message || data?.error || text || '').toString().slice(0, 120);
      const reason =
        r.status === 401 || r.status === 403 ? 'not_subscribed_or_auth' :
        r.status === 429 ? 'rate_limited' :
        `http_${r.status}${msg ? `:${msg}` : ''}`;
      return { ok: false, status: r.status, data, text, reason };
    }
    return { ok: true, status: r.status, data, text };
  } catch (err) {
    if (err?.name === 'AbortError' && signal?.aborted) throw err;
    return { ok: false, status: 0, reason: err?.name === 'TimeoutError' ? 'timeout' : err?.message || 'network_error' };
  }
}

async function queryRapidProvider(provider, id, q, key, signal) {
  const host = RAPID_HOST[provider];

  // 1. niketagup / youtube-mp36 -> "Get MP3"
  if (provider === 'youtube-mp36') {
    const url = `https://${host}/dl?id=${encodeURIComponent(id)}`;
    const waits = [1200, 1500, 2000, 2200, 2500];
    for (let i = 0; i <= waits.length; i++) {
      const res = await fetchRapidJsonOrText(url, host, key, 10000, signal);
      if (!res.ok) return { reason: res.reason };
      const d = res.data;
      const status = String(d?.status || '').toLowerCase();
      const link = extractRapidLink(d);
      if ((status === 'ok' || status === 'success' || !status) && link) {
        return { result: { provider, host, url: link, ext: 'mp3', title: d?.title, durationSec: parseRapidDurationSec(d?.duration || d?.lengthSeconds) } };
      }
      if (status === 'processing' && i < waits.length) {
        await rapidSleep(waits[i], signal);
        continue;
      }
      return { reason: d?.msg || d?.message || status || 'no_link' };
    }
    return { reason: 'processing_timeout' };
  }

  // 2. nguyenmanhict-MuTUtGWD7K / youtube-mp3-2025 -> "Download/Stream M4A (G)"
  if (provider === 'youtube-mp3-2025') {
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
      const link = extractRapidLink(res.data) || extractRapidLink(res.text);
      const col = !link ? extractRapidAudioFromCollections(res.data) : null;
      const finalUrl = link || col?.url;
      if (finalUrl) {
        const fmt = String(res.data?.format || col?.ext || '').toLowerCase();
        const ext = fmt.includes('mp3') ? 'mp3' : (fmt.includes('m4a') || url.includes('m4a')) ? 'm4a' : 'audio';
        return { result: { provider, host, url: finalUrl, ext, title: res.data?.title, durationSec: parseRapidDurationSec(res.data?.duration || res.data?.lengthSeconds) } };
      }
      lastReason = res.data?.message || res.data?.error || 'no_link';
    }
    return { reason: lastReason };
  }

  // 3. nikzeferis / youtube-mp3-audio-video-downloader -> "Get Video Information"
  if (provider === 'youtube-mp3-audio-video-downloader') {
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
      const direct = extractRapidLink(d) || extractRapidLink(res.text);
      const col = extractRapidAudioFromCollections(d) || extractRapidAudioFromCollections(res.data);
      const finalUrl = col?.url || direct;
      if (finalUrl) {
        return {
          result: {
            provider,
            host,
            url: finalUrl,
            ext: col?.ext || (finalUrl.includes('.mp3') ? 'mp3' : 'audio'),
            title: d?.title,
            durationSec: parseRapidDurationSec(d?.duration || d?.lengthSeconds || d?.length_seconds),
          },
        };
      }
      lastReason = d?.message || d?.error || 'no_audio_stream';
    }
    return { reason: lastReason };
  }

  return { reason: 'unknown_provider' };
}

async function downloadUrlToTempFile(url, destPath, timeoutMs, signal) {
  try {
    const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    const r = await fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*',
      },
      signal: sig,
    });
    if (!r.ok) return { ok: false, error: `CDN HTTP ${r.status}` };
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return { ok: false, error: 'CDN returned HTML instead of audio' };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 4096) return { ok: false, error: `Audio payload too small (${buf.length}B)` };
    writeFileSync(destPath, buf);
    return { ok: true, size: buf.length };
  } catch (err) {
    if (err?.name === 'AbortError' && signal?.aborted) return { ok: false, aborted: true, error: 'Client closed' };
    return { ok: false, error: err?.name === 'TimeoutError' ? 'CDN fetch timed out' : err?.message || 'CDN fetch failed' };
  }
}

function getYoutubeStrategies() {
  const s1Args = ['--extractor-args', 'youtube:player_client=tv,web_safari', '--js-runtimes', 'node'];
  if (potReady) s1Args.push('--extractor-args', `youtubepot-bgutilhttp:base_url=${POT_URL}`);

  const s2Args = ['--extractor-args', 'youtube:player_client=android_vr,ios;player_skip=webpage,configs'];

  const s3Args = ['--extractor-args', 'youtube:player_client=mweb', '--js-runtimes', 'node'];
  if (potReady) s3Args.push('--extractor-args', `youtubepot-bgutilhttp:base_url=${POT_URL}`);

  return [
    { name: 'S1', label: 'tv,web_safari+pot', args: s1Args, timeoutMs: 20000, useCookies: true },
    { name: 'S2', label: 'android_vr,ios', args: s2Args, timeoutMs: 15000, useCookies: true },
    { name: 'S3', label: 'mweb+pot', args: s3Args, timeoutMs: 20000, useCookies: true },
  ];
}

function sendFileAndCleanup(req, res, filePath, size, filesToRemove, headers) {
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) res.setHeader(k, String(v));
  }
  res.setHeader('Content-Length', String(size));
  res.status(200);

  let cleaned = false;
  const cleanAll = () => {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(safetyTimer);
    for (const f of filesToRemove) {
      if (f) unlink(f).catch(() => {});
    }
  };
  const safetyTimer = setTimeout(cleanAll, 2 * 60 * 1000);
  safetyTimer.unref?.();

  const rs = createReadStream(filePath);
  rs.on('error', () => {
    cleanAll();
    if (!res.headersSent) res.status(500).end();
    else res.destroy();
  });
  res.on('finish', cleanAll);
  res.on('close', cleanAll);
  req.on('close', () => {
    rs.destroy();
    cleanAll();
  });
  rs.pipe(res);
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Vibe Hai"><title>Vibe Hai</title><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF5A45"/><stop offset=".5" stop-color="#E8456B"/><stop offset="1" stop-color="#2FC2A8"/></linearGradient><radialGradient id="bg" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#18181F"/><stop offset="1" stop-color="#0E0E12"/></radialGradient><radialGradient id="vinyl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#15151B"/><stop offset=".65" stop-color="#0D0D11"/><stop offset="1" stop-color="#09090C"/></radialGradient><linearGradient id="bevel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".5" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient><linearGradient id="metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#CFCCC2"/><stop offset=".35" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#E9E6DC"/><stop offset="1" stop-color="#B9B6AB"/></linearGradient><linearGradient id="metalV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C9C6BB"/></linearGradient><radialGradient id="cap" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#E4E1D6"/><stop offset="1" stop-color="#A9A69B"/></radialGradient><linearGradient id="lg" x1=".15" y1=".1" x2=".85" y2=".9"><stop offset="0" stop-color="#FF5A45"/><stop offset=".48" stop-color="#E8456B"/><stop offset="1" stop-color="#2FC2A8"/></linearGradient></defs><rect width="512" height="512" rx="104" fill="url(#bg)"/><rect x="2" y="2" width="508" height="508" rx="102" fill="none" stroke="#6A6A7E" stroke-width="5"/><circle cx="256" cy="256" r="197" fill="#101015" stroke="#1D1D25" stroke-width="2"/><circle cx="256" cy="256" r="192" fill="url(#vinyl)"/><circle cx="256" cy="256" r="191" fill="none" stroke="url(#bevel)" stroke-width="2"/><circle cx="256" cy="256" r="150" fill="none" stroke="#2A2A34" stroke-width="1.2"/><circle cx="256" cy="256" r="122" fill="none" stroke="#2A2A34" stroke-width="1.2"/><circle cx="256" cy="256" r="92" fill="none" stroke="#34343F" stroke-width="1.2"/><circle cx="256" cy="256" r="80" fill="#0A0A0D"/><circle cx="256" cy="256" r="76" fill="url(#lg)"/><circle cx="256" cy="256" r="61" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="1.2"/><circle cx="256" cy="256" r="13" fill="#0E0E12"/><circle cx="256" cy="256" r="13" fill="none" stroke="#F4F3EE" stroke-opacity=".8" stroke-width="2"/><circle cx="432" cy="86" r="32" fill="#15151B" stroke="#2A2A34" stroke-width="3"/><path d="M432 86L418 262L342 350" fill="none" stroke="url(#metal)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><circle cx="432" cy="86" r="22" fill="url(#cap)" stroke="#8A877C" stroke-width="1.2"/><g transform="translate(327.6 366.7) rotate(130.8)"><rect x="-28.5" y="-13.5" width="57" height="27" rx="9" fill="url(#metalV)"/><rect x="-6" y="-8" width="26" height="16" rx="4" fill="#15151B"/><rect x="-4" y="-6" width="22" height="3" rx="1.5" fill="url(#g)"/></g></svg>`;

const LANDING_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Vibe Hai</title>
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root { color-scheme: dark; --grad: linear-gradient(115deg, #FF5A45 0%, #E8456B 48%, #2FC2A8 100%); --cd: min(56vw, 76dvh); }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100dvh; overflow-x: hidden; background: #07070A; color: #F2F1EC; font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
    .stage { position: relative; min-height: 100dvh; width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; padding: clamp(28px, 6vw, 84px); gap: clamp(24px, 5vw, 72px); isolation: isolate; overflow: hidden; background: radial-gradient(62% 52% at 12% 14%, rgba(255, 90, 69, .32), transparent 70%), radial-gradient(58% 50% at 88% 86%, rgba(47, 194, 168, .28), transparent 70%), radial-gradient(48% 48% at 52% 48%, rgba(232, 69, 107, .20), transparent 72%), #07070A; }
    .stage::before { content: ""; position: fixed; inset: 0; z-index: 1; pointer-events: none; -webkit-backdrop-filter: blur(22px); backdrop-filter: blur(22px); background: radial-gradient(circle at 30% 45%, rgba(7, 7, 10, .14), rgba(7, 7, 10, .48) 78%); }
    .cd-ambient { position: fixed; left: -8vw; top: 50%; width: clamp(320px, 62vw, 780px); aspect-ratio: 1; transform: translateY(-50%); border-radius: 50%; z-index: 0; pointer-events: none; filter: blur(42px); opacity: .72; background: conic-gradient(from 40deg, rgba(255, 90, 69, .65), rgba(232, 69, 107, .55), rgba(47, 194, 168, .6), rgba(255, 90, 69, .65)); animation: spinSlow 24s linear infinite; }
    .cd-col { position: relative; z-index: 2; display: grid; place-items: center; }
    .wcd { position: relative; width: min(100%, clamp(240px, 38vw, 480px)); aspect-ratio: 1; border-radius: 50%; background: repeating-radial-gradient(circle at 50% 50%, #0a0a0e 0 1.6px, #17171e 1.6px 3.2px), #0a0a0d; box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .08), 0 -36px 120px -20px rgba(255, 90, 69, .48), 0 42px 120px -20px rgba(47, 194, 168, .44), 0 28px 60px rgba(0, 0, 0, .7); }
    .wcd::before { content: ""; position: absolute; inset: 0; border-radius: 50%; padding: 2.5px; pointer-events: none; background: conic-gradient(from 210deg, #FF5A45, #E8456B 25%, rgba(255, 255, 255, .14) 45%, #2FC2A8 70%, rgba(255, 255, 255, .14) 85%, #FF5A45); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
    .wcd-sheen { position: absolute; inset: 0; border-radius: 50%; mix-blend-mode: screen; animation: spinSlow 9s linear infinite; background: conic-gradient(from 0deg, transparent 0 6%, rgba(255, 255, 255, .16) 10%, transparent 17%, transparent 45%, rgba(47, 194, 168, .24) 55%, transparent 62%, transparent 80%, rgba(255, 90, 69, .22) 88%, transparent 95%); }
    .wcd-label { position: absolute; inset: 33%; border-radius: 50%; animation: spinSlow 6s linear infinite; background: conic-gradient(from 0deg, #FF5A45, #E8456B, #2FC2A8, #E8456B, #FF5A45); box-shadow: 0 0 0 7px #0a0a0d, inset 0 0 0 2px rgba(255, 255, 255, .3), 0 0 54px rgba(232, 69, 107, .42); }
    .wcd-label::before { content: ""; position: absolute; inset: 15%; border-radius: 50%; border: 3px dotted rgba(255, 255, 255, .58); }
    .wcd-label::after { content: ""; position: absolute; inset: 43%; border-radius: 50%; background: #0a0a0d; box-shadow: 0 0 0 2px rgba(255, 255, 255, .78); }
    @keyframes spinSlow { to { transform: rotate(360deg); } }
    .hero { position: relative; z-index: 2; max-width: 500px; display: grid; justify-items: start; gap: 20px; }
    .brand { display: inline-flex; align-items: center; gap: 14px; }
    .brand img { width: 52px; height: 52px; border-radius: 13px; display: block; box-shadow: 0 10px 28px rgba(0, 0, 0, .55); flex-shrink: 0; }
    .brand-name { font-size: 24px; font-weight: 800; letter-spacing: -.03em; white-space: nowrap; }
    h1 { margin: 0; font-size: clamp(2.25rem, 4.4vw, 3.75rem); line-height: 1.04; font-weight: 800; letter-spacing: -.035em; text-wrap: balance; }
    h1 span { background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-fill-color: transparent; }
    p { margin: 0; font-size: clamp(15px, 1.4vw, 17px); line-height: 1.6; color: rgba(242, 241, 236, .76); max-width: 42ch; }
    .cta { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 50px; padding: 14px 30px; border-radius: 999px; background: var(--grad); color: #fff; font-size: 16px; font-weight: 700; letter-spacing: -.01em; text-decoration: none; white-space: nowrap; box-shadow: 0 14px 36px rgba(232, 69, 107, .35); transition: transform .18s cubic-bezier(.16, 1, .3, 1), filter .18s ease; }
    .cta:hover { transform: translateY(-2px); filter: brightness(1.06); }
    @media (max-width: 859.98px) {
      .stage { grid-template-columns: 1fr; align-content: center; justify-items: center; text-align: center; padding: calc(env(safe-area-inset-top, 0px) + 28px) 24px calc(env(safe-area-inset-bottom, 0px) + 32px); }
      .cd-col { position: fixed; inset: 0; z-index: 0; pointer-events: none; display: grid; place-items: center; }
      .wcd { width: min(86vw, 440px); filter: blur(5px); opacity: .68; }
      .hero { justify-items: center; gap: 18px; }
      .brand img { width: 56px; height: 56px; }
      .cta { width: min(100%, 280px); }
    }
    @media (prefers-reduced-motion: reduce) { .cd-ambient, .wcd-sheen, .wcd-label { animation: none; } .cta { transition: none; } }
  </style>
</head>
<body>
  <main class="stage">
    <div class="cd-ambient" aria-hidden="true"></div>
    <div class="cd-col" aria-hidden="true"><div class="wcd"><i class="wcd-sheen"></i><i class="wcd-label"></i></div></div>
    <section class="hero">
      <div class="brand"><img src="/icon.svg" alt="Vibe Hai" width="52" height="52" /><span class="brand-name">Vibe Hai</span></div>
      <h1>Your music, <span>always in spin.</span></h1>
      <p>Stream millions of tracks, build shared playlists, and download crisp MP3s straight to your device.</p>
      <a class="cta" href="${MAIN_SITE}"><span>Open Vibe Hai</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 5 7 7-7 7"/></svg></a>
    </section>
  </main>
</body>
</html>`;

// Root, icon & health telemetry (Phase A0)
app.get('/icon.svg', (_req, res) => { res.status(200).type('image/svg+xml').send(ICON_SVG); });
app.get('/', (_req, res) => { res.status(200).type('html').send(LANDING_HTML); });
app.head('/', (_req, res) => { res.status(200).end(); });

app.get('/health', (_req, res) => {
  const rapidProviders = getActiveRapidProviders();
  res.status(200).json({
    ok: true,
    service: 'vibe-hai-mp3-worker',
    rapidapi: { configured: rapidProviders.length > 0, providers: rapidProviders },
    ytdlp: ytdlpVersion,
    pot: potReady,
    cookies: !!cookiesPath,
    fallbackAllowed: FALLBACK_ALLOWED,
    lastYtdlpUpdate: lastYtdlpUpdate ? new Date(lastYtdlpUpdate).toISOString() : null,
    queue: { running: activeJobs, waiting: waitQueue.length, max: MAX_JOBS },
    lastOk,
    lastError,
    uptime: Math.round(process.uptime()),
  });
});
app.head('/health', (_req, res) => { res.status(200).end(); });

// Admin: force yt-dlp self-update
app.post('/admin/update-ytdlp', async (req, res) => {
  if (!checkBearer(req)) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  const result = await runYtdlpSelfUpdate();
  res.status(result.ok ? 200 : 500).json(result);
});

// Phase A0: Diagnostic endpoint (metadata-only across strategies, never returns audio)
app.get('/diag', async (req, res) => {
  if (!checkBearer(req)) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  const id = String(req.query.id || '').trim();
  if (!VALID_ID.test(id)) return res.status(400).json({ ok: false, error: 'Invalid video id' });

  const ytUrl = `https://www.youtube.com/watch?v=${id}`;
  const strategies = getYoutubeStrategies();
  const results = [];

  for (const st of strategies) {
    const t0 = Date.now();
    const args = [
      '--dump-single-json',
      '--no-download',
      '--no-playlist',
      '--geo-bypass',
      '--force-ipv4',
      '--socket-timeout', '15',
      ...st.args,
    ];
    if (cookiesPath && st.useCookies) args.push('--cookies', cookiesPath);
    args.push(ytUrl);

    const r = await execCapture('yt-dlp', args, st.timeoutMs);
    const ms = Date.now() - t0;
    let parsed = null;
    if (r.code === 0 && r.stdout.trim()) {
      try { parsed = JSON.parse(r.stdout); } catch {}
    }
    const audioFormats = Array.isArray(parsed?.formats)
      ? parsed.formats.filter((f) => f?.acodec && f.acodec !== 'none').length
      : 0;
    const code = r.code === 0 && parsed ? 'ok' : r.timedOut ? 'timeout' : classifyError(r.stderr);
    results.push({
      strategy: st.name,
      label: st.label,
      ok: r.code === 0 && !!parsed,
      code,
      ms,
      title: parsed?.title || null,
      duration: parsed?.duration || null,
      audioFormats,
      stderr: r.code === 0 ? '' : r.stderr.trim().slice(-500),
    });
  }

  const rapidResults = [];
  for (const rp of getActiveRapidProviders()) {
    const t0 = Date.now();
    const out = await queryRapidProvider(rp, id, '192', getRapidKey(rp));
    rapidResults.push({
      provider: rp,
      host: RAPID_HOST[rp],
      ok: !!out.result?.url,
      reason: out.reason || null,
      title: out.result?.title || null,
      duration: out.result?.durationSec || null,
      ms: Date.now() - t0,
    });
  }

  res.status(200).json({
    ok: rapidResults.some((r) => r.ok) || results.some((r) => r.ok),
    id,
    rapidapi: rapidResults,
    ytdlp: ytdlpVersion,
    pot: potReady,
    cookies: !!cookiesPath,
    results,
  });
});

// Phase A1: Multi-strategy YouTube + opt-in strict fallback MP3 download
app.get('/mp3', async (req, res) => {
  const id = String(req.query.id || '').trim();
  const qRaw = String(req.query.q || '192').trim();
  const q = VALID_Q.has(qRaw) ? qRaw : '192';
  const title = String(req.query.title || '').trim().slice(0, 140);
  const artist = String(req.query.artist || '').trim().slice(0, 100);
  const dur = Math.max(0, Math.round(Number(req.query.dur || req.query.duration || 0)) || 0);
  const skipTags = req.query.tags === '0';
  const fallbackReq = req.query.fallback === '1';
  const uid = String(req.query.uid || '');

  if (!VALID_ID.test(id)) {
    return res.status(400).json({ ok: false, code: 'invalid_id', message: 'Invalid video ID', detail: 'Invalid id', tried: [] });
  }

  // Auth: accept either Bearer secret or signed HMAC ticket
  if (SECRET && !checkBearer(req)) {
    const exp = req.query.exp;
    const sig = String(req.query.sig || '');
    const v = verifySignedTicket(`${id}|${q}|${exp}|${uid}`, sig, exp);
    if (!v.ok) {
      return res.status(401).json({ ok: false, code: 'unauthorized', message: v.reason || 'Unauthorized', detail: v.reason, tried: [] });
    }
  }

  const clientCtl = new AbortController();
  req.on('close', () => { if (!res.writableEnded) clientCtl.abort(); });

  const gotSlot = await acquireJob(clientCtl.signal);
  if (!gotSlot) {
    if (clientCtl.signal.aborted || res.headersSent) return;
    return res.status(503).json({
      ok: false,
      code: 'busy',
      retryAfter: 10,
      message: friendlyMessage('busy'),
      detail: 'Worker concurrency queue full after 25s',
      tried: [],
    });
  }

  const jobId = randomUUID().slice(0, 8);
  const outPath = join(tmpdir(), `vh-${id}-${jobId}.mp3`);
  const coverPath = join(tmpdir(), `vh-cov-${id}-${jobId}.jpg`);
  let hasCover = false;

  const cleanupTemp = () => {
    try { if (existsSync(outPath)) unlinkSync(outPath); } catch {}
    try { if (existsSync(coverPath)) unlinkSync(coverPath); } catch {}
  };

  try {
    console.log(`[worker] GET /mp3 id=${id} q=${q}k dur=${dur}s fallback=${fallbackReq ? 1 : 0} pot=${potReady} active=${activeJobs}/${MAX_JOBS}`);

    const coverPromise = skipTags ? Promise.resolve(false) : fetchCoverToFile(id, coverPath);
    hasCover = await coverPromise;

    const ytUrl = `https://www.youtube.com/watch?v=${id}`;
    const tried = [];
    let lastCode = 'unknown';
    let lastDetail = 'Extraction failed';
    let lastStrategy = 'R1';

    // Priority 1: RapidAPI YouTube-to-MP3 chain (1 primary + 4 fallbacks)
    const rapidProviders = getActiveRapidProviders();
    for (const rp of rapidProviders) {
      if (clientCtl.signal.aborted) {
        cleanupTemp();
        return;
      }
      const label = `rapidapi:${rp}`;
      tried.push(label);
      lastStrategy = label;
      const qr = await queryRapidProvider(rp, id, q, getRapidKey(rp), clientCtl.signal).catch((e) => {
        if (e?.name === 'AbortError') return { aborted: true };
        return { reason: e?.message || 'rapidapi_error' };
      });
      if (qr.aborted || clientCtl.signal.aborted) {
        cleanupTemp();
        return;
      }
      if (!qr.result?.url) {
        lastDetail = `${rp}: ${qr.reason || 'no_link'}`;
        console.warn(`[worker] RapidAPI ${rp} failed id=${id}: ${lastDetail}`);
        continue;
      }
      if (dur > 0 && qr.result.durationSec && Math.abs(qr.result.durationSec - dur) > 15) {
        lastDetail = `${rp}: duration_mismatch(${qr.result.durationSec}s vs ${dur}s)`;
        console.warn(`[worker] RapidAPI ${rp} rejected id=${id}: ${lastDetail}`);
        continue;
      }

      const rapidRawPath = join(tmpdir(), `vh-rapid-${id}-${jobId}.${qr.result.ext || 'audio'}`);
      const dl = await downloadUrlToTempFile(qr.result.url, rapidRawPath, 22000, clientCtl.signal);
      if (dl.aborted || clientCtl.signal.aborted) {
        try { if (existsSync(rapidRawPath)) unlinkSync(rapidRawPath); } catch {}
        cleanupTemp();
        return;
      }
      if (!dl.ok) {
        try { if (existsSync(rapidRawPath)) unlinkSync(rapidRawPath); } catch {}
        lastDetail = `${rp}: ${dl.error}`;
        console.warn(`[worker] RapidAPI ${rp} CDN fetch failed id=${id}: ${dl.error}`);
        continue;
      }

      const conv = await runUrlToMp3File(
        rapidRawPath,
        outPath,
        hasCover ? coverPath : '',
        q,
        title,
        artist,
        skipTags,
        22000,
        clientCtl.signal,
      );
      try { if (existsSync(rapidRawPath)) unlinkSync(rapidRawPath); } catch {}

      if (conv.aborted) {
        cleanupTemp();
        return;
      }
      if (conv.ok) {
        lastOk = { id, strategy: label, source: label, bytes: conv.size, at: new Date().toISOString() };
        console.log(`[worker] Streamed ${label} id=${id} bytes=${conv.size}`);
        const baseName = safeName(title, artist, id);
        sendFileAndCleanup(req, res, outPath, conv.size, [outPath, hasCover ? coverPath : ''], {
          'Content-Type': 'audio/mpeg',
          'Content-Disposition': contentDisposition(`${baseName}.mp3`),
          'X-Audio-Format': 'mp3',
          'X-Download-Mode': 'worker',
          'X-Source': label,
          'X-Matched-Title': qr.result.title || title || id,
          'Cache-Control': 'no-store',
        });
        return;
      }
      lastDetail = `${rp}: ${conv.error || 'ffmpeg_failed'}`;
      console.warn(`[worker] RapidAPI ${rp} encode failed id=${id}: ${conv.error}`);
      try { if (existsSync(outPath)) unlinkSync(outPath); } catch {}
    }

    // Priority 2: Direct yt-dlp YouTube strategies (S1 -> S2 -> S3)
    const strategies = getYoutubeStrategies();
    for (const st of strategies) {
      if (clientCtl.signal.aborted) {
        cleanupTemp();
        return;
      }
      tried.push(st.name);
      lastStrategy = st.name;
      const r = await runYtdlpStrategyToMp3File(
        ytUrl,
        outPath,
        hasCover ? coverPath : '',
        q,
        title,
        artist,
        skipTags,
        st.args,
        st.useCookies,
        st.timeoutMs,
        clientCtl.signal,
      );
      if (r.aborted) {
        cleanupTemp();
        return;
      }
      if (r.ok) {
        lastOk = { id, strategy: st.name, source: 'youtube', bytes: r.size, at: new Date().toISOString() };
        console.log(`[worker] Streamed YouTube (${st.name}) id=${id} bytes=${r.size}`);
        const baseName = safeName(title, artist, id);
        sendFileAndCleanup(req, res, outPath, r.size, [outPath, hasCover ? coverPath : ''], {
          'Content-Type': 'audio/mpeg',
          'Content-Disposition': contentDisposition(`${baseName}.mp3`),
          'X-Audio-Format': 'mp3',
          'X-Download-Mode': 'worker',
          'X-Source': 'youtube',
          'X-Matched-Title': title || id,
          'Cache-Control': 'no-store',
        });
        return;
      }
      lastCode = r.code || 'unknown';
      lastDetail = r.error || 'Strategy failed';
      console.warn(`[worker] ${st.name} (${st.label}) failed id=${id} code=${lastCode}: ${lastDetail.slice(0, 180)}`);
      try { if (existsSync(outPath)) unlinkSync(outPath); } catch {}
    }

    // Opt-in strict fallback (ONLY when fallback=1 is passed AND title + dur > 0 are known)
    if (fallbackReq && FALLBACK_ALLOWED && title) {
      if (dur <= 0) {
        cleanupTemp();
        lastError = { id, code: 'no_exact_match', message: 'Missing track duration for strict fallback', strategy: 'fallback', at: new Date().toISOString() };
        return res.status(422).json({
          ok: false,
          code: 'no_exact_match',
          message: friendlyMessage('no_exact_match'),
          detail: 'Duration is required for closest-match verification',
          tried,
        });
      }

      const candidates = [
        await findJioSaavnStrict(title, artist, dur, q),
        await findAudiusStrict(title, artist, dur),
        await findHearThisStrict(title, artist, dur),
      ].filter(Boolean);

      for (const cand of candidates) {
        if (clientCtl.signal.aborted) {
          cleanupTemp();
          return;
        }
        tried.push(cand.source);
        const r = await runUrlToMp3File(
          cand.url,
          outPath,
          hasCover ? coverPath : '',
          q,
          title,
          artist,
          skipTags,
          20000,
          clientCtl.signal,
        );
        if (r.aborted) {
          cleanupTemp();
          return;
        }
        if (r.ok) {
          lastOk = { id, strategy: cand.source, source: cand.source, bytes: r.size, at: new Date().toISOString() };
          console.log(`[worker] Streamed ${cand.source} id=${id} matched="${cand.matchedTitle}" bytes=${r.size}`);
          const baseName = safeName(title, artist, id);
          sendFileAndCleanup(req, res, outPath, r.size, [outPath, hasCover ? coverPath : ''], {
            'Content-Type': 'audio/mpeg',
            'Content-Disposition': contentDisposition(`${baseName}.mp3`),
            'X-Audio-Format': 'mp3',
            'X-Download-Mode': 'worker',
            'X-Source': cand.source,
            'X-Matched-Title': cand.matchedTitle || title,
            'Cache-Control': 'no-store',
          });
          return;
        }
        try { if (existsSync(outPath)) unlinkSync(outPath); } catch {}
      }

      cleanupTemp();
      lastError = { id, code: 'no_exact_match', message: 'No strict fallback candidate matched', strategy: 'fallback', at: new Date().toISOString() };
      return res.status(422).json({
        ok: false,
        code: 'no_exact_match',
        message: friendlyMessage('no_exact_match'),
        detail: 'Strict title, artist, and ±6s duration checks rejected all candidates.',
        tried,
      });
    }

    cleanupTemp();
    const canFallback = Boolean(FALLBACK_ALLOWED && title && dur > 0);
    const outCode = lastCode === 'unknown' ? 'youtube_failed' : lastCode;
    const status = outCode === 'rate_limited' ? 429 : 502;
    lastError = { id, code: outCode, message: lastDetail.slice(0, 200), strategy: lastStrategy, at: new Date().toISOString() };
    return res.status(status).json({
      ok: false,
      code: outCode,
      message: friendlyMessage(outCode),
      detail: lastDetail.slice(0, 260),
      tried,
      ...(canFallback ? { canFallback: true } : {}),
      ...(outCode === 'rate_limited' ? { retryAfter: 10 } : {}),
    });
  } catch (err) {
    cleanupTemp();
    const msg = err?.message || String(err);
    lastError = { id, code: 'unknown', message: msg.slice(0, 200), strategy: 'error', at: new Date().toISOString() };
    if (!res.headersSent) {
      res.status(502).json({
        ok: false,
        code: 'youtube_failed',
        message: friendlyMessage('youtube_failed'),
        detail: msg.slice(0, 200),
        tried: [],
      });
    }
  } finally {
    releaseJob();
  }
});

// Phase B5: Range-capable /stream endpoint for React Native TrackPlayer (Engine B)
const streamInflight = new Map();

function mimeForExt(ext) {
  const e = String(ext || '').toLowerCase();
  if (e === 'm4a' || e === 'mp4') return 'audio/mp4';
  if (e === 'webm') return 'audio/webm';
  if (e === 'opus' || e === 'ogg') return 'audio/ogg';
  return 'audio/mpeg';
}

function findCachedStream(id) {
  const dir = tmpdir();
  const prefix = `vh-stream-${id}.`;
  try {
    for (const f of readdirSync(dir)) {
      if (f.startsWith(prefix) && !f.endsWith('.part')) {
        const full = join(dir, f);
        const st = statSync(full);
        if (Date.now() - st.mtimeMs < STREAM_TTL_MS && st.size > 4096) {
          const ext = f.slice(prefix.length);
          return { path: full, size: st.size, mime: mimeForExt(ext) };
        }
      }
    }
  } catch {}
  return null;
}

// Periodic cleanup of expired /tmp stream cache files
setInterval(() => {
  const dir = tmpdir();
  try {
    const now = Date.now();
    for (const f of readdirSync(dir)) {
      if (f.startsWith('vh-stream-') || f.startsWith('vh-')) {
        const full = join(dir, f);
        try {
          const st = statSync(full);
          if (now - st.mtimeMs > STREAM_TTL_MS) unlinkSync(full);
        } catch {}
      }
    }
  } catch {}
}, 5 * 60 * 1000).unref?.();

async function ensureStreamFile(id) {
  const cached = findCachedStream(id);
  if (cached) return cached;

  if (streamInflight.has(id)) return streamInflight.get(id);

  const p = (async () => {
    const outTpl = join(tmpdir(), `vh-stream-${id}.%(ext)s`);
    const ytUrl = `https://www.youtube.com/watch?v=${id}`;
    const strategies = getYoutubeStrategies();
    let lastCode = 'unknown';
    let lastErr = 'Stream extraction failed';

    for (const st of strategies) {
      const args = [
        '-f', 'bestaudio[ext=m4a]/bestaudio[acodec=opus]/bestaudio/best',
        '--no-playlist',
        '--geo-bypass',
        '--force-ipv4',
        '--socket-timeout', '15',
        '--retries', '2',
        '--extractor-retries', '2',
        '-o', outTpl,
        ...st.args,
      ];
      if (cookiesPath && st.useCookies) args.push('--cookies', cookiesPath);
      args.push(ytUrl);

      const r = await execCapture('yt-dlp', args, st.timeoutMs);
      if (r.code === 0) {
        const found = findCachedStream(id);
        if (found) {
          lastOk = { id, strategy: st.name, source: 'youtube-stream', bytes: found.size, at: new Date().toISOString() };
          return found;
        }
      }
      lastCode = r.timedOut ? 'timeout' : classifyError(r.stderr);
      lastErr = r.stderr.trim().slice(-300) || lastErr;
    }

    // Fallback for /stream: try RapidAPI providers if yt-dlp strategies all failed
    for (const rp of getActiveRapidProviders()) {
      const qr = await queryRapidProvider(rp, id, '192', getRapidKey(rp)).catch(() => ({}));
      if (!qr?.result?.url) continue;
      const ext = qr.result.ext === 'm4a' || qr.result.ext === 'webm' ? qr.result.ext : 'mp3';
      const streamOut = join(tmpdir(), `vh-stream-${id}.${ext}`);
      const dl = await downloadUrlToTempFile(qr.result.url, streamOut, 22000);
      if (dl.ok) {
        const found = findCachedStream(id);
        if (found) {
          lastOk = { id, strategy: `rapidapi:${rp}`, source: `rapidapi:${rp}-stream`, bytes: found.size, at: new Date().toISOString() };
          return found;
        }
      }
      try { if (existsSync(streamOut)) unlinkSync(streamOut); } catch {}
    }

    const err = new Error(lastErr);
    err.code = lastCode;
    throw err;
  })().finally(() => {
    streamInflight.delete(id);
  });

  streamInflight.set(id, p);
  return p;
}

app.get('/stream', async (req, res) => {
  const id = String(req.query.id || '').trim();
  const uid = String(req.query.uid || '');

  if (!VALID_ID.test(id)) {
    return res.status(400).json({ ok: false, code: 'invalid_id', message: 'Invalid video ID' });
  }

  if (SECRET && !checkBearer(req)) {
    const exp = req.query.exp;
    const sig = String(req.query.sig || '');
    const v = verifySignedTicket(`stream|${id}|${exp}|${uid}`, sig, exp);
    if (!v.ok) {
      return res.status(401).json({ ok: false, code: 'unauthorized', message: v.reason || 'Unauthorized' });
    }
  }

  try {
    const file = await ensureStreamFile(id);
    const total = file.size;
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=600');

    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      if (!m) {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).end();
      }
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      const rs = createReadStream(file.path, { start, end });
      req.on('close', () => rs.destroy());
      rs.pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', String(total));
    const rs = createReadStream(file.path);
    req.on('close', () => rs.destroy());
    rs.pipe(res);
  } catch (err) {
    const code = err?.code || 'youtube_failed';
    lastError = { id, code, message: String(err?.message || err).slice(0, 200), strategy: 'stream', at: new Date().toISOString() };
    res.status(code === 'rate_limited' ? 429 : 502).json({
      ok: false,
      code,
      message: friendlyMessage(code),
      detail: String(err?.message || err).slice(0, 200),
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Vibe Hai MP3 worker v2 listening on 0.0.0.0:${PORT}`);
});
