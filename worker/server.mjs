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

// Pure-JS DES-ECB decryption for JioSaavn fallback when YouTube blocks datacenter IPs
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
function cleanQuery(title, artist) {
  const parts = title.replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ').replace(/[|•·–—]+/g, ' | ').split('|')
    .map((p) => p.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const coreTitle = parts[0] || title.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const extra = parts[1] && parts[1].length <= 36 ? parts[1] : '';
  const cleanArtist = artist && !LABEL_NAMES.test(artist.trim()) ? artist.replace(/\s*-\s*Topic$/i, '').trim() : '';
  return { coreTitle, query: [coreTitle, extra || cleanArtist].filter(Boolean).join(' ').trim() || title };
}
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);

async function findJioSaavnUrl(title, artist, qKbps) {
  if (!title.trim()) return null;
  const { coreTitle, query } = cleanQuery(title, artist);
  try {
    const sr = await fetch(`https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&ctx=web6dot0&n=6&q=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!sr.ok) return null;
    const sj = await sr.json();
    const list = Array.isArray(sj?.results) ? sj.results : [];
    const titleWords = words(coreTitle);
    const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover/i.test(`${title} ${artist}`);
    let best = null, bestScore = -1;
    for (const item of list) {
      const candTitle = String(item?.song || '');
      const candAll = `${candTitle} ${item?.album || ''} ${item?.primary_artists || ''} ${item?.singers || ''}`.toLowerCase();
      if (!wantRemix && /\b(nightcore|karaoke|instrumental|8d|ringtone|lofi|cover)\b/i.test(candTitle)) continue;
      const candTitleWords = new Set(words(candTitle));
      const matched = titleWords.filter((w) => candTitleWords.has(w) || candAll.includes(w)).length;
      const ratio = titleWords.length ? matched / titleWords.length : 0;
      if (ratio < 0.65) continue;
      const cleanArtist = artist && !LABEL_NAMES.test(artist.trim()) ? artist.replace(/\s*-\s*Topic$/i, '').trim() : '';
      let bonus = 0;
      if (cleanArtist && words(cleanArtist).some((w) => candAll.includes(w))) bonus += 0.35;
      if (title.toLowerCase().includes(String(item?.album || '___').toLowerCase())) bonus += 0.25;
      if (ratio + bonus > bestScore) { bestScore = ratio + bonus; best = item; }
    }
    if (!best?.id) return null;
    const dr = await fetch(`https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&ctx=web6dot0&pids=${encodeURIComponent(best.id)}`, {
      signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!dr.ok) return null;
    const song = (await dr.json())?.songs?.[0];
    if (!song?.encrypted_media_url) return null;
    const baseUrl = decryptDesEcb(song.encrypted_media_url);
    if (!baseUrl.startsWith('http')) return null;
    const suffix = Number(qKbps) >= 256 ? '_320.' : Number(qKbps) >= 160 ? '_160.' : '_96.';
    for (const u of [baseUrl.replace(/_\d+\./, suffix), baseUrl.replace(/_\d+\./, '_320.'), baseUrl]) {
      try { const hr = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(3000) }); if (hr.ok) return u; } catch {}
    }
    return baseUrl;
  } catch { return null; }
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
app.get('/', (_req, res) => { res.status(200).type('html').send(LANDING_HTML); });
app.head('/', (_req, res) => { res.status(200).end(); });

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'vibe-hai-mp3-worker', uptime: Math.round(process.uptime()) });
});
app.head('/health', (_req, res) => { res.status(200).end(); });

function buildFfmpegArgs(inputArg, q, title, artist, skipTags) {
  const args = ['-loglevel', 'error', '-i', inputArg, '-vn', '-c:a', 'libmp3lame', '-b:a', `${q}k`, '-f', 'mp3'];
  if (skipTags) {
    args.push('-map_metadata', '-1', '-write_id3v1', '0', '-id3v2_version', '0');
  } else {
    args.push('-id3v2_version', '3');
    if (title) args.push('-metadata', `title=${title}`);
    if (artist) args.push('-metadata', `artist=${artist}`);
  }
  args.push('pipe:1');
  return args;
}

function streamYtdlpToMp3(target, q, title, artist, skipTags, useYoutubeSkip, req, res) {
  return new Promise((resolve) => {
    const args = ['-f', 'bestaudio/best', '--no-playlist', '--geo-bypass', '--force-ipv4', '-o', '-'];
    if (useYoutubeSkip) {
      args.push('--extractor-args', 'youtube:player_client=android_vr,ios;player_skip=webpage,configs');
    }
    if (cookiesPath && useYoutubeSkip) args.push('--cookies', cookiesPath);
    args.push(target);

    const ytdlp = spawn('yt-dlp', args);
    const ffmpeg = spawn('ffmpeg', buildFfmpegArgs('pipe:0', q, title, artist, skipTags));

    let ytdlpErr = '';
    let ffErr = '';
    let startedStreaming = false;
    let settled = false;
    let totalBytes = 0;
    const headChunks = [];
    let headBytes = 0;

    const cleanup = () => {
      try { ytdlp.kill('SIGKILL'); } catch {}
      try { ffmpeg.kill('SIGKILL'); } catch {}
    };

    const failBeforeStream = (reason) => {
      if (settled || startedStreaming) return;
      settled = true;
      cleanup();
      resolve({ ok: false, streamed: false, error: (ytdlpErr || ffErr || reason || 'Extraction failed').trim().slice(0, 300) });
    };

    ytdlp.stderr.on('data', (c) => { ytdlpErr = (ytdlpErr + c.toString()).slice(-2000); });
    ffmpeg.stderr.on('data', (c) => { ffErr = (ffErr + c.toString()).slice(-2000); });

    ytdlp.stdout.on('data', (c) => {
      if (!ffmpeg.stdin.destroyed && !ffmpeg.stdin.write(c)) ytdlp.stdout.pause();
    });
    ffmpeg.stdin.on('drain', () => { if (!ytdlp.stdout.destroyed) ytdlp.stdout.resume(); });
    ytdlp.stdout.on('end', () => { if (!ffmpeg.stdin.destroyed) ffmpeg.stdin.end(); });
    ffmpeg.stdin.on('error', () => {});

    ffmpeg.stdout.on('data', (c) => {
      if (settled && !startedStreaming) return;
      totalBytes += c.length;
      if (!startedStreaming) {
        headChunks.push(c);
        headBytes += c.length;
        if (headBytes >= 4096) {
          startedStreaming = true;
          settled = true;
          res.status(200);
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'no-store');
          for (const h of headChunks) res.write(h);
          headChunks.length = 0;
        }
      } else if (!res.writableEnded) {
        if (!res.write(c)) ffmpeg.stdout.pause();
      }
    });

    const onDrain = () => { if (!ffmpeg.stdout.destroyed) ffmpeg.stdout.resume(); };
    const onClose = () => { cleanup(); if (!settled) { settled = true; resolve({ ok: false, streamed: true, error: 'Client closed' }); } };
    res.on('drain', onDrain);
    req.on('close', onClose);

    ytdlp.on('error', (e) => failBeforeStream(e.message));
    ffmpeg.on('error', (e) => failBeforeStream(e.message));
    ffmpeg.on('close', (code) => {
      res.off('drain', onDrain);
      req.off('close', onClose);
      if (startedStreaming) {
        if (!res.writableEnded) res.end();
        resolve({ ok: true, streamed: true, bytes: totalBytes });
        return;
      }
      if (code === 0 && headBytes > 1024 && !res.headersSent) {
        settled = true;
        res.status(200);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        for (const h of headChunks) res.write(h);
        res.end();
        resolve({ ok: true, streamed: true, bytes: totalBytes });
        return;
      }
      failBeforeStream(`ffmpeg exit ${code}`);
    });
  });
}

function streamUrlToMp3(audioUrl, q, title, artist, skipTags, req, res) {
  return new Promise((resolve) => {
    const ffmpeg = spawn('ffmpeg', buildFfmpegArgs(audioUrl, q, title, artist, skipTags));
    let ffErr = '';
    let startedStreaming = false;
    let settled = false;
    let totalBytes = 0;
    const headChunks = [];
    let headBytes = 0;

    const cleanup = () => { try { ffmpeg.kill('SIGKILL'); } catch {} };
    ffmpeg.stderr.on('data', (c) => { ffErr = (ffErr + c.toString()).slice(-2000); });
    ffmpeg.stdout.on('data', (c) => {
      if (settled && !startedStreaming) return;
      totalBytes += c.length;
      if (!startedStreaming) {
        headChunks.push(c);
        headBytes += c.length;
        if (headBytes >= 4096) {
          startedStreaming = true;
          settled = true;
          res.status(200);
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'no-store');
          for (const h of headChunks) res.write(h);
          headChunks.length = 0;
        }
      } else if (!res.writableEnded) {
        if (!res.write(c)) ffmpeg.stdout.pause();
      }
    });

    const onDrain = () => { if (!ffmpeg.stdout.destroyed) ffmpeg.stdout.resume(); };
    const onClose = () => { cleanup(); if (!settled) { settled = true; resolve({ ok: false, streamed: true, error: 'Client closed' }); } };
    res.on('drain', onDrain);
    req.on('close', onClose);
    ffmpeg.on('error', (e) => { if (!settled) { settled = true; cleanup(); resolve({ ok: false, streamed: false, error: e.message }); } });
    ffmpeg.on('close', (code) => {
      res.off('drain', onDrain);
      req.off('close', onClose);
      if (startedStreaming) {
        if (!res.writableEnded) res.end();
        resolve({ ok: true, streamed: true, bytes: totalBytes });
        return;
      }
      if (code === 0 && headBytes > 1024 && !res.headersSent) {
        settled = true;
        res.status(200);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        for (const h of headChunks) res.write(h);
        res.end();
        resolve({ ok: true, streamed: true, bytes: totalBytes });
        return;
      }
      if (!settled) { settled = true; resolve({ ok: false, streamed: false, error: ffErr || `ffmpeg exit ${code}` }); }
    });
  });
}

app.get('/mp3', async (req, res) => {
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

  console.log(`[worker] GET /mp3 id=${id} q=${q}k title="${title}"`);

  // 1. Try YouTube directly via yt-dlp (skipping webpage fetch to avoid 429)
  const ytRes = await streamYtdlpToMp3(`https://www.youtube.com/watch?v=${id}`, q, title, artist, skipTags, true, req, res);
  if (ytRes.ok) {
    console.log(`[worker] Streamed YouTube id=${id} bytes=${ytRes.bytes}`);
    return;
  }
  if (ytRes.streamed || res.headersSent) return;
  console.warn(`[worker] YouTube yt-dlp failed for ${id}: ${ytRes.error}`);

  // 2. Fallback to JioSaavn studio audio match when Render IP is rate-limited / bot-gated by YouTube
  if (title) {
    const saavnUrl = await findJioSaavnUrl(title, artist, q);
    if (saavnUrl) {
      console.log(`[worker] Trying JioSaavn fallback for id=${id}`);
      const jRes = await streamUrlToMp3(saavnUrl, q, title, artist, skipTags, req, res);
      if (jRes.ok) {
        console.log(`[worker] Streamed JioSaavn id=${id} bytes=${jRes.bytes}`);
        return;
      }
      if (jRes.streamed || res.headersSent) return;
      console.warn(`[worker] JioSaavn stream failed: ${jRes.error}`);
    }

    // 3. Fallback to SoundCloud search via yt-dlp
    const { query } = cleanQuery(title, artist);
    console.log(`[worker] Trying SoundCloud fallback for "${query}"`);
    const scRes = await streamYtdlpToMp3(`scsearch1:${query}`, q, title, artist, skipTags, false, req, res);
    if (scRes.ok) {
      console.log(`[worker] Streamed SoundCloud id=${id} bytes=${scRes.bytes}`);
      return;
    }
    if (scRes.streamed || res.headersSent) return;
    console.warn(`[worker] SoundCloud failed: ${scRes.error}`);
  }

  if (!res.headersSent) {
    res.status(502).json({ error: ytRes.error || 'Could not extract audio for this track' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Vibe Hai MP3 worker listening on 0.0.0.0:${PORT}`);
});
