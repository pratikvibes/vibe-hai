import express from 'express';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const SECRET = (process.env.MP3_WORKER_SECRET || '').trim();
const MAIN_SITE = (process.env.MAIN_APP_URL || 'https://vibe-hai.vercel.app').trim();
const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);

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

const LANDING_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Vibe Hai MP3 Worker</title>
  <style>
    :root { color-scheme: dark; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
      background: #07070A; color: #F2F1EC; font-family: system-ui, -apple-system, sans-serif;
    }
    .card {
      max-width: 440px; width: 100%; padding: 28px; border-radius: 20px;
      background: #15151B; border: 1px solid #2A2A34; text-align: center;
      box-shadow: 0 24px 64px rgba(0,0,0,.6);
    }
    .dot {
      display: inline-block; width: 10px; height: 10px; border-radius: 50%;
      background: #2FC2A8; margin-right: 8px; box-shadow: 0 0 12px #2FC2A8;
    }
    .status { font-size: 13px; color: #A9A9B5; letter-spacing: .04em; text-transform: uppercase; font-weight: 600; }
    h1 { margin: 12px 0 8px; font-size: 24px; }
    p { margin: 0 0 22px; color: #A9A9B5; line-height: 1.5; font-size: 15px; }
    a.btn {
      display: inline-block; padding: 12px 24px; border-radius: 999px; font-weight: 700;
      text-decoration: none; color: #fff;
      background: linear-gradient(110deg, #FF5A45 0%, #E8456B 48%, #2FC2A8 100%);
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="status"><span class="dot"></span>MP3 Audio Worker Online</div>
    <h1>Vibe Hai Audio Server</h1>
    <p>This server converts and streams MP3 audio for Vibe Hai. To listen and download songs, open the main website.</p>
    <a class="btn" href="${MAIN_SITE}">Go to ${MAIN_SITE.replace(/^https?:\/\//, '')}</a>
  </main>
</body>
</html>`;

// Root route returns 200 OK for UptimeRobot 24/7 monitoring and links visitors to the main app
app.get('/', (_req, res) => {
  res.status(200).type('html').send(LANDING_HTML);
});
app.head('/', (_req, res) => {
  res.status(200).end();
});

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'vibe-hai-mp3-worker', uptime: Math.round(process.uptime()) });
});
app.head('/health', (_req, res) => {
  res.status(200).end();
});

app.get('/mp3', (req, res) => {
  if (SECRET) {
    const auth = req.headers.authorization || '';
    const qSec = typeof req.query.secret === 'string' ? req.query.secret.trim() : '';
    if (auth !== `Bearer ${SECRET}` && qSec !== SECRET) {
      console.warn('[worker] Unauthorized /mp3 request');
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  const id = String(req.query.id || '').trim();
  const qRaw = String(req.query.q || '192').trim();
  const q = VALID_Q.has(qRaw) ? qRaw : '192';
  const title = String(req.query.title || '').trim().slice(0, 140);
  const artist = String(req.query.artist || '').trim().slice(0, 100);
  const skipTags = req.query.tags === '0';

  if (!VALID_ID.test(id)) {
    return res.status(400).json({ error: 'Invalid video id' });
  }

  console.log(`[worker] GET /mp3 id=${id} q=${q}k tags=${skipTags ? 'off' : 'on'}`);

  const url = `https://www.youtube.com/watch?v=${id}`;
  const ytdlpArgs = [
    '-f',
    'bestaudio/best',
    '--no-playlist',
    '--geo-bypass',
    '--force-ipv4',
    '--extractor-args',
    'youtube:player_client=android_vr,ios,tv_embedded,web',
    '-o',
    '-',
  ];
  if (cookiesPath) {
    ytdlpArgs.push('--cookies', cookiesPath);
  }
  ytdlpArgs.push(url);

  const ytdlp = spawn('yt-dlp', ytdlpArgs);

  const ffArgs = [
    '-loglevel',
    'error',
    '-i',
    'pipe:0',
    '-vn',
    '-c:a',
    'libmp3lame',
    '-b:a',
    `${q}k`,
    '-f',
    'mp3',
  ];
  if (skipTags) {
    ffArgs.push('-map_metadata', '-1', '-write_id3v1', '0', '-id3v2_version', '0');
  } else {
    ffArgs.push('-id3v2_version', '3');
    if (title) ffArgs.push('-metadata', `title=${title}`);
    if (artist) ffArgs.push('-metadata', `artist=${artist}`);
  }
  ffArgs.push('pipe:1');

  const ffmpeg = spawn('ffmpeg', ffArgs);

  let ytdlpErr = '';
  let ffErr = '';
  let startedStreaming = false;
  let finished = false;
  let totalBytes = 0;
  const headChunks = [];
  let headBytes = 0;

  const cleanup = () => {
    try { ytdlp.kill('SIGKILL'); } catch {}
    try { ffmpeg.kill('SIGKILL'); } catch {}
  };

  const failBeforeStream = (reason) => {
    if (finished || startedStreaming || res.headersSent) return;
    finished = true;
    cleanup();
    const detail = (ytdlpErr || ffErr || reason || 'Failed to extract audio').trim().slice(0, 300);
    console.error(`[worker] Failed id=${id}: ${detail}`);
    res.status(502).json({ error: detail });
  };

  ytdlp.stderr.on('data', (chunk) => {
    ytdlpErr += chunk.toString();
    if (ytdlpErr.length > 2000) ytdlpErr = ytdlpErr.slice(-2000);
  });

  ffmpeg.stderr.on('data', (chunk) => {
    ffErr += chunk.toString();
    if (ffErr.length > 2000) ffErr = ffErr.slice(-2000);
  });

  ytdlp.stdout.on('data', (chunk) => {
    if (!ffmpeg.stdin.destroyed) {
      const ok = ffmpeg.stdin.write(chunk);
      if (!ok) ytdlp.stdout.pause();
    }
  });
  ffmpeg.stdin.on('drain', () => {
    if (!ytdlp.stdout.destroyed) ytdlp.stdout.resume();
  });
  ytdlp.stdout.on('end', () => {
    if (!ffmpeg.stdin.destroyed) ffmpeg.stdin.end();
  });
  ffmpeg.stdin.on('error', () => {});

  // Buffer the first 4 KB before sending 200 OK so we NEVER serve an empty/corrupt 0-byte MP3
  ffmpeg.stdout.on('data', (chunk) => {
    if (finished) return;
    totalBytes += chunk.length;
    if (!startedStreaming) {
      headChunks.push(chunk);
      headBytes += chunk.length;
      if (headBytes >= 4096) {
        startedStreaming = true;
        res.status(200);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        for (const h of headChunks) res.write(h);
        headChunks.length = 0;
      }
    } else {
      const ok = res.write(chunk);
      if (!ok) ffmpeg.stdout.pause();
    }
  });

  res.on('drain', () => {
    if (!ffmpeg.stdout.destroyed) ffmpeg.stdout.resume();
  });

  req.on('close', () => {
    if (!finished && !res.writableEnded) {
      finished = true;
      cleanup();
    }
  });

  ytdlp.on('error', (e) => failBeforeStream(e.message));
  ffmpeg.on('error', (e) => failBeforeStream(e.message));

  ffmpeg.on('close', (code) => {
    if (finished) return;
    if (!startedStreaming) {
      if (code === 0 && headBytes > 1024) {
        startedStreaming = true;
        finished = true;
        res.status(200);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        for (const h of headChunks) res.write(h);
        res.end();
        console.log(`[worker] Streamed id=${id} bytes=${totalBytes}`);
      } else {
        failBeforeStream(`ffmpeg exited with code ${code} (${headBytes} bytes)`);
      }
      return;
    }
    finished = true;
    if (!res.writableEnded) res.end();
    console.log(`[worker] Streamed id=${id} bytes=${totalBytes} code=${code}`);
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Vibe Hai MP3 worker listening on 0.0.0.0:${PORT}`);
});
