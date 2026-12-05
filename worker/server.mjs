import express from 'express';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync, unlinkSync, writeFileSync, readdirSync, renameSync } from 'node:fs';
import { readFile, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CONVERTER_SITES,
  getPlaywrightStatus,
  getWorkerConverterHealth,
  resolveConverterSitesToFile45s,
} from './converters.mjs';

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
const JOB_QUEUE_WAIT_MS = 25000;
const STREAM_TTL_MS = 20 * 60 * 1000;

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
      next.resolve(true);
      return;
    }
  }
  activeJobs = Math.max(0, activeJobs - 1);
}

const shutdown = () => {
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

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

function friendlyMessage(code) {
  switch (code) {
    case 'rate_limited':
      return 'Converter sites slowed down our server temporarily. Retrying shortly...';
    case 'busy':
      return 'Server is busy converting other songs. Please wait a moment.';
    case 'timeout':
      return 'Conversion took too long. Try again.';
    default:
      return 'Could not extract audio from converter sites.';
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

function runUrlToMp3File(inputPath, outPath, coverPath, q, title, artist, skipTags, timeoutMs, signal) {
  return new Promise((resolve) => {
    const ffmpeg = spawn('ffmpeg', buildFfmpegToFileArgs(inputPath, outPath, q, title, artist, skipTags, coverPath));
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
      done({ ok: false, code: 'timeout', error: `Transcode timed out after ${Math.round(timeoutMs / 1000)}s` });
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
  <style>
    :root { color-scheme: dark; --grad: linear-gradient(115deg, #FF5A45 0%, #E8456B 48%, #2FC2A8 100%); }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100dvh; background: #07070A; color: #F2F1EC; font-family: system-ui, -apple-system, sans-serif; display: grid; place-items: center; }
    .hero { max-width: 520px; padding: 32px; display: grid; gap: 18px; }
    h1 { margin: 0; font-size: 2.2rem; }
    h1 span { background: var(--grad); -webkit-background-clip: text; color: transparent; }
    p { margin: 0; color: rgba(242,241,236,.75); line-height: 1.6; }
    .cta { display: inline-flex; width: fit-content; padding: 12px 24px; border-radius: 999px; background: var(--grad); color: #fff; font-weight: 700; text-decoration: none; }
  </style>
</head>
<body>
  <main class="hero">
    <h1>Your music, <span>always in spin.</span></h1>
    <p>Dedicated converter render worker for Vibe Hai MP3 downloads and streaming.</p>
    <a class="cta" href="${MAIN_SITE}">Open Vibe Hai</a>
  </main>
</body>
</html>`;

app.get('/icon.svg', (_req, res) => { res.status(200).type('image/svg+xml').send(ICON_SVG); });
app.get('/', (_req, res) => { res.status(200).type('html').send(LANDING_HTML); });
app.head('/', (_req, res) => { res.status(200).end(); });

app.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'vibe-hai-converter-worker',
    converters: {
      enabled: true,
      sites: CONVERTER_SITES,
      health: getWorkerConverterHealth(),
      playwright: getPlaywrightStatus(),
    },
    queue: { running: activeJobs, waiting: waitQueue.length, max: MAX_JOBS },
    lastOk,
    lastError,
    uptime: Math.round(process.uptime()),
  });
});
app.head('/health', (_req, res) => { res.status(200).end(); });

// Diagnostic endpoint running live converter race
app.get('/diag', async (req, res) => {
  if (!checkBearer(req)) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  const id = String(req.query.id || '').trim();
  if (!VALID_ID.test(id)) return res.status(400).json({ ok: false, error: 'Invalid video id' });

  const tmpRaw = join(tmpdir(), `vh-diag-${id}-${randomUUID().slice(0, 6)}`);
  const out = await resolveConverterSitesToFile45s(id, '192', tmpRaw, undefined, { budgetMs: 45_000 });
  const size = out.winner?.size || 0;
  try { if (out.winner?.filePath && existsSync(out.winner.filePath)) unlinkSync(out.winner.filePath); } catch {}

  res.status(200).json({
    ok: !!out.winner,
    id,
    winner: out.winner ? { provider: out.winner.result.provider, mode: out.winner.result.mode, size } : null,
    attempts: out.attempts,
  });
});

// Exclusive 3-site converter MP3 endpoint with ffmpeg normalization & ID3 cover embedding
app.get('/mp3', async (req, res) => {
  const id = String(req.query.id || '').trim();
  const qRaw = String(req.query.q || '192').trim();
  const q = VALID_Q.has(qRaw) ? qRaw : '192';
  const title = String(req.query.title || '').trim().slice(0, 140);
  const artist = String(req.query.artist || '').trim().slice(0, 100);
  const skipTags = req.query.tags === '0';
  const skipHttp = req.query.skip_http === '1';
  const uid = String(req.query.uid || '');

  if (!VALID_ID.test(id)) {
    return res.status(400).json({ ok: false, code: 'invalid_id', message: 'Invalid video ID', detail: 'Invalid id', tried: [] });
  }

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
    console.log(`[worker] GET /mp3 id=${id} q=${q}k skipHttp=${skipHttp} active=${activeJobs}/${MAX_JOBS}`);

    const coverPromise = skipTags ? Promise.resolve(false) : fetchCoverToFile(id, coverPath);
    hasCover = await coverPromise;

    const convRawBase = join(tmpdir(), `vh-conv-${id}-${jobId}`);
    const race = await resolveConverterSitesToFile45s(id, q, convRawBase, clientCtl.signal, {
      skipHttp,
      budgetMs: 45_000,
    });

    const tried = race.attempts.map((a) => `${a.provider}:${a.mode}(w${a.wave})`);
    let lastDetail = race.attempts.length
      ? race.attempts.map((a) => `${a.provider}[${a.mode}]:${a.reason || (a.ok ? 'ok' : 'failed')}`).join('; ')
      : 'All 3 converter sites failed';

    if (race.winner?.filePath) {
      const label = `converter:${race.winner.result.provider}:${race.winner.result.mode}`;
      const conv = await runUrlToMp3File(
        race.winner.filePath,
        outPath,
        hasCover ? coverPath : '',
        q,
        title,
        artist,
        skipTags,
        25000,
        clientCtl.signal,
      );
      try { if (existsSync(race.winner.filePath)) unlinkSync(race.winner.filePath); } catch {}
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
          'X-Matched-Title': race.winner.result.title || title || id,
          'Cache-Control': 'no-store',
        });
        return;
      }
      lastDetail = `${label}: ${conv.error || 'ffmpeg_failed'}`;
      console.warn(`[worker] ${label} encode failed id=${id}: ${conv.error}`);
      try { if (existsSync(outPath)) unlinkSync(outPath); } catch {}
    }

    cleanupTemp();
    const rateLimited = race.attempts.length > 0 && race.attempts.every((a) => a.reason === 'rate_limited');
    const outCode = rateLimited ? 'rate_limited' : 'converter_failed';
    lastError = { id, code: outCode, message: lastDetail.slice(0, 200), strategy: 'converter', at: new Date().toISOString() };
    return res.status(rateLimited ? 429 : 502).json({
      ok: false,
      code: outCode,
      message: friendlyMessage(outCode),
      detail: lastDetail.slice(0, 260),
      tried,
      ...(rateLimited ? { retryAfter: 10 } : {}),
    });
  } catch (err) {
    cleanupTemp();
    const msg = err?.message || String(err);
    lastError = { id, code: 'unknown', message: msg.slice(0, 200), strategy: 'error', at: new Date().toISOString() };
    if (!res.headersSent) {
      res.status(502).json({
        ok: false,
        code: 'converter_failed',
        message: friendlyMessage('converter_failed'),
        detail: msg.slice(0, 200),
        tried: [],
      });
    }
  } finally {
    releaseJob();
  }
});

// Range-capable /stream endpoint backed exclusively by the 3 converter sites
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
    const tmpRawBase = join(tmpdir(), `vh-streamraw-${id}-${randomUUID().slice(0, 6)}`);
    const race = await resolveConverterSitesToFile45s(id, '192', tmpRawBase, undefined, { budgetMs: 45_000 });
    if (race.winner?.filePath) {
      const ext = race.winner.result.ext === 'm4a' || race.winner.result.ext === 'webm' ? race.winner.result.ext : 'mp3';
      const dest = join(tmpdir(), `vh-stream-${id}.${ext}`);
      try {
        renameSync(race.winner.filePath, dest);
      } catch {
        writeFileSync(dest, await readFile(race.winner.filePath));
        try { unlinkSync(race.winner.filePath); } catch {}
      }
      const found = findCachedStream(id);
      if (found) {
        const label = `converter:${race.winner.result.provider}:${race.winner.result.mode}`;
        lastOk = { id, strategy: label, source: `${label}-stream`, bytes: found.size, at: new Date().toISOString() };
        return found;
      }
    }

    const detail = race.attempts.map((a) => `${a.provider}:${a.reason || 'failed'}`).join('; ') || 'All 3 converter sites failed';
    const err = new Error(detail);
    err.code = 'converter_failed';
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
    const code = err?.code || 'converter_failed';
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
  console.log(`Vibe Hai converter worker listening on 0.0.0.0:${PORT}`);
});
