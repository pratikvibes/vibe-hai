import express from 'express';
import { spawn } from 'node:child_process';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const SECRET = process.env.MP3_WORKER_SECRET || '';
const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/mp3', (req, res) => {
  if (SECRET) {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${SECRET}`) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  const id = String(req.query.id || '').trim();
  const qRaw = String(req.query.q || '192').trim();
  const q = VALID_Q.has(qRaw) ? qRaw : '192';
  const title = String(req.query.title || '').trim().slice(0, 140);
  const artist = String(req.query.artist || '').trim().slice(0, 100);

  if (!VALID_ID.test(id)) {
    return res.status(400).json({ error: 'Invalid video id' });
  }

  const url = `https://www.youtube.com/watch?v=${id}`;
  const ytdlp = spawn('yt-dlp', [
    '-f',
    'bestaudio/best',
    '--no-playlist',
    '-o',
    '-',
    url,
  ]);

  const ffArgs = [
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
  if (title) ffArgs.push('-metadata', `title=${title}`);
  if (artist) ffArgs.push('-metadata', `artist=${artist}`);
  ffArgs.push('pipe:1');

  const ffmpeg = spawn('ffmpeg', ffArgs);

  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'no-store');

  ytdlp.stdout.pipe(ffmpeg.stdin);
  ffmpeg.stdout.pipe(res);

  const cleanup = () => {
    try { ytdlp.kill('SIGKILL'); } catch {}
    try { ffmpeg.kill('SIGKILL'); } catch {}
  };

  req.on('close', cleanup);
  ytdlp.on('error', () => { if (!res.headersSent) res.status(502).end(); cleanup(); });
  ffmpeg.on('error', () => { if (!res.headersSent) res.status(502).end(); cleanup(); });
  ffmpeg.on('close', (code) => {
    if (code !== 0 && !res.headersSent) res.status(502).end();
    else if (!res.writableEnded) res.end();
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Vibe Hai MP3 worker listening on 0.0.0.0:${PORT}`);
});
