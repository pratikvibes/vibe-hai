import express from 'express';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const SECRET = (process.env.MP3_WORKER_SECRET || '').trim();
const rawMain = (process.env.MAIN_APP_URL || 'https://vibe-hai.vercel.app').trim();
const MAIN_SITE = /^https?:\/\//i.test(rawMain) ? rawMain : `https://${rawMain}`;
const VALID_ID = /^[\w-]{11}$/;
const VALID_Q = new Set(['128', '192', '320']);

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
  return { coreTitle, query: [coreTitle, extra || cleanArtist].filter(Boolean).join(' ').trim() || title, cleanArtist };
}
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);

async function queryJioSaavn(searchTerm, title, coreTitle, cleanArtist, wantRemix) {
  const sr = await fetch(`https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&ctx=web6dot0&n=8&q=${encodeURIComponent(searchTerm)}`, {
    signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!sr.ok) return null;
  const sj = await sr.json();
  const list = Array.isArray(sj?.results) ? sj.results : [];
  const titleWords = words(coreTitle);
  const titleLower = title.toLowerCase();
  let best = null, bestScore = -1;
  for (const item of list) {
    const dur = Number(item?.more_info?.duration || item?.duration || 0);
    if (dur > 0 && dur < 45) continue;
    const candTitle = String(item?.song || '');
    const candAll = `${candTitle} ${item?.album || ''} ${item?.primary_artists || ''} ${item?.singers || ''}`.toLowerCase();
    if (!wantRemix && /\b(nightcore|karaoke|instrumental|8d|ringtone|lofi|cover)\b/i.test(candTitle)) continue;
    const candTitleWords = new Set(words(candTitle));
    const matched = titleWords.filter((w) => candTitleWords.has(w) || candAll.includes(w)).length;
    const ratio = titleWords.length ? matched / titleWords.length : 0;
    if (ratio < 0.65) continue;
    let bonus = 0;
    if (cleanArtist && words(cleanArtist).some((w) => candAll.includes(w))) bonus += 0.35;
    if (item?.album && titleLower.includes(String(item.album).toLowerCase())) bonus += 0.25;
    if (ratio + bonus > bestScore) { bestScore = ratio + bonus; best = item; }
  }
  return best?.id ? String(best.id) : null;
}

async function findJioSaavnUrl(title, artist, qKbps) {
  if (!title.trim()) return null;
  const { coreTitle, query, cleanArtist } = cleanQuery(title, artist);
  const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover/i.test(`${title} ${artist}`);
  try {
    let songId = await queryJioSaavn(query, title, coreTitle, cleanArtist, wantRemix);
    if (!songId && coreTitle && coreTitle.toLowerCase() !== query.toLowerCase()) {
      songId = await queryJioSaavn(coreTitle, title, coreTitle, cleanArtist, wantRemix);
    }
    if (!songId) return null;
    const dr = await fetch(`https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&ctx=web6dot0&pids=${encodeURIComponent(songId)}`, {
      signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' },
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

function scoreWideCandidate(candTitle, candArtist, candDurSec, coreTitle, cleanArtist, wantRemix) {
  if (candDurSec > 0 && (candDurSec < 45 || candDurSec > 900)) return -1;
  if (!wantRemix && /\b(nightcore|karaoke|instrumental|8d|ringtone|lofi|cover|tribute|rehearsal|podcast)\b/i.test(candTitle)) return -1;
  const titleWords = words(coreTitle);
  if (!titleWords.length) return -1;
  const candTitleWords = words(candTitle);
  const candSet = new Set(candTitleWords);
  const candAll = `${candTitle} ${candArtist}`.toLowerCase();
  const ratio = titleWords.filter((w) => candSet.has(w)).length / titleWords.length;
  if (ratio < 0.78 || candTitleWords.length > titleWords.length + 6) return -1;
  let artistMatched = false;
  if (cleanArtist) {
    const aWords = words(cleanArtist);
    artistMatched = aWords.length > 0 && aWords.some((w) => candAll.includes(w));
    if (titleWords.length <= 2 && !artistMatched) return -1;
  }
  let score = ratio + (artistMatched ? 0.45 : 0);
  if (!wantRemix && !/\b(remix|bootleg|mashup|flip|slowed|reverb|edit)\b/i.test(candTitle)) score += 0.2;
  return score;
}

async function findAudiusUrl(title, artist) {
  if (!title.trim()) return null;
  const { coreTitle, query, cleanArtist } = cleanQuery(title, artist);
  const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover|edit/i.test(`${title} ${artist}`);
  try {
    const sr = await fetch(`https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=vibehai`, {
      signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' },
    });
    if (!sr.ok) return null;
    const list = (await sr.json())?.data;
    if (!Array.isArray(list)) return null;
    let best = null, bestScore = -1;
    for (const item of list.slice(0, 10)) {
      if (!item?.id || item?.is_streamable === false) continue;
      const sc = scoreWideCandidate(String(item.title || ''), String(item.user?.name || item.user?.handle || ''), Number(item.duration || 0), coreTitle, cleanArtist, wantRemix);
      if (sc > bestScore) { bestScore = sc; best = item; }
    }
    if (!best?.id) return null;
    const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(String(best.id))}/stream?app_name=vibehai`;
    const hr = await fetch(streamUrl, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
    return hr.ok ? streamUrl : null;
  } catch { return null; }
}

async function findHearThisUrl(title, artist) {
  if (!title.trim()) return null;
  const { coreTitle, query, cleanArtist } = cleanQuery(title, artist);
  const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover|edit/i.test(`${title} ${artist}`);
  try {
    const sr = await fetch(`https://api-v2.hearthis.at/search/?t=${encodeURIComponent(query)}&count=8`, {
      signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' },
    });
    if (!sr.ok) return null;
    const list = await sr.json();
    if (!Array.isArray(list)) return null;
    let best = null, bestScore = -1;
    for (const item of list) {
      if (typeof item?.stream_url !== 'string' || !item.stream_url.startsWith('http')) continue;
      const sc = scoreWideCandidate(String(item.title || ''), String(item.user?.username || item.user?.permalink || ''), Number(item.duration || 0), coreTitle, cleanArtist, wantRemix);
      if (sc > bestScore) { bestScore = sc; best = item; }
    }
    if (!best?.stream_url) return null;
    const hr = await fetch(best.stream_url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
    return hr.ok ? best.stream_url : null;
  } catch { return null; }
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
    :root {
      color-scheme: dark;
      --grad: linear-gradient(115deg, #FF5A45 0%, #E8456B 48%, #2FC2A8 100%);
      --cd: min(56vw, 76dvh);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100dvh;
      overflow-x: hidden;
      background: #07070A;
      color: #F2F1EC;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .stage {
      position: relative;
      min-height: 100dvh;
      width: 100%;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: center;
      padding: clamp(28px, 6vw, 84px);
      gap: clamp(24px, 5vw, 72px);
      isolation: isolate;
      overflow: hidden;
      background:
        radial-gradient(62% 52% at 12% 14%, rgba(255, 90, 69, .32), transparent 70%),
        radial-gradient(58% 50% at 88% 86%, rgba(47, 194, 168, .28), transparent 70%),
        radial-gradient(48% 48% at 52% 48%, rgba(232, 69, 107, .20), transparent 72%),
        #07070A;
    }
    /* Ambient blurred glass sheen over the gradient canvas */
    .stage::before {
      content: "";
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      -webkit-backdrop-filter: blur(22px);
      backdrop-filter: blur(22px);
      background: radial-gradient(circle at 30% 45%, rgba(7, 7, 10, .14), rgba(7, 7, 10, .48) 78%);
    }
    /* Soft blurred ambient CD glow in the far background */
    .cd-ambient {
      position: fixed;
      left: -8vw;
      top: 50%;
      width: clamp(320px, 62vw, 780px);
      aspect-ratio: 1;
      transform: translateY(-50%);
      border-radius: 50%;
      z-index: 0;
      pointer-events: none;
      filter: blur(42px);
      opacity: .72;
      background: conic-gradient(from 40deg, rgba(255, 90, 69, .65), rgba(232, 69, 107, .55), rgba(47, 194, 168, .6), rgba(255, 90, 69, .65));
      animation: spinSlow 24s linear infinite;
    }
    /* Crisp spinning vinyl CD */
    .cd-col {
      position: relative;
      z-index: 2;
      display: grid;
      place-items: center;
    }
    .wcd {
      position: relative;
      width: min(100%, clamp(240px, 38vw, 480px));
      aspect-ratio: 1;
      border-radius: 50%;
      background: repeating-radial-gradient(circle at 50% 50%, #0a0a0e 0 1.6px, #17171e 1.6px 3.2px), #0a0a0d;
      box-shadow:
        0 0 0 1.5px rgba(255, 255, 255, .08),
        0 -36px 120px -20px rgba(255, 90, 69, .48),
        0 42px 120px -20px rgba(47, 194, 168, .44),
        0 28px 60px rgba(0, 0, 0, .7);
    }
    .wcd::before {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: 50%;
      padding: 2.5px;
      pointer-events: none;
      background: conic-gradient(from 210deg, #FF5A45, #E8456B 25%, rgba(255, 255, 255, .14) 45%, #2FC2A8 70%, rgba(255, 255, 255, .14) 85%, #FF5A45);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
    }
    .wcd-sheen {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      mix-blend-mode: screen;
      animation: spinSlow 9s linear infinite;
      background: conic-gradient(from 0deg, transparent 0 6%, rgba(255, 255, 255, .16) 10%, transparent 17%, transparent 45%, rgba(47, 194, 168, .24) 55%, transparent 62%, transparent 80%, rgba(255, 90, 69, .22) 88%, transparent 95%);
    }
    .wcd-label {
      position: absolute;
      inset: 33%;
      border-radius: 50%;
      animation: spinSlow 6s linear infinite;
      background: conic-gradient(from 0deg, #FF5A45, #E8456B, #2FC2A8, #E8456B, #FF5A45);
      box-shadow: 0 0 0 7px #0a0a0d, inset 0 0 0 2px rgba(255, 255, 255, .3), 0 0 54px rgba(232, 69, 107, .42);
    }
    .wcd-label::before {
      content: "";
      position: absolute;
      inset: 15%;
      border-radius: 50%;
      border: 3px dotted rgba(255, 255, 255, .58);
    }
    .wcd-label::after {
      content: "";
      position: absolute;
      inset: 43%;
      border-radius: 50%;
      background: #0a0a0d;
      box-shadow: 0 0 0 2px rgba(255, 255, 255, .78);
    }
    @keyframes spinSlow { to { transform: rotate(360deg); } }

    /* Unboxed foreground content straight on the backdrop */
    .hero {
      position: relative;
      z-index: 2;
      max-width: 500px;
      display: grid;
      justify-items: start;
      gap: 20px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 14px;
    }
    .brand img {
      width: 52px;
      height: 52px;
      border-radius: 13px;
      display: block;
      box-shadow: 0 10px 28px rgba(0, 0, 0, .55);
      flex-shrink: 0;
    }
    .brand-name {
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -.03em;
      white-space: nowrap;
    }
    h1 {
      margin: 0;
      font-size: clamp(2.25rem, 4.4vw, 3.75rem);
      line-height: 1.04;
      font-weight: 800;
      letter-spacing: -.035em;
      text-wrap: balance;
    }
    h1 span {
      background: var(--grad);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      -webkit-text-fill-color: transparent;
    }
    p {
      margin: 0;
      font-size: clamp(15px, 1.4vw, 17px);
      line-height: 1.6;
      color: rgba(242, 241, 236, .76);
      max-width: 42ch;
    }
    .cta {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      min-height: 50px;
      padding: 14px 30px;
      border-radius: 999px;
      background: var(--grad);
      color: #fff;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: -.01em;
      text-decoration: none;
      white-space: nowrap;
      box-shadow: 0 14px 36px rgba(232, 69, 107, .35);
      transition: transform .18s cubic-bezier(.16, 1, .3, 1), filter .18s ease;
    }
    .cta:hover { transform: translateY(-2px); filter: brightness(1.06); }
    .cta:active { transform: translateY(0); }
    .cta:focus-visible { outline: 2px solid #fff; outline-offset: 4px; }

    /* Mobile & Tablet: unboxed foreground centered cleanly over softly blurred spinning vinyl */
    @media (max-width: 859.98px) {
      .stage {
        grid-template-columns: 1fr;
        align-content: center;
        justify-items: center;
        text-align: center;
        padding: calc(env(safe-area-inset-top, 0px) + 28px) 24px calc(env(safe-area-inset-bottom, 0px) + 32px);
      }
      .cd-col {
        position: fixed;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        display: grid;
        place-items: center;
      }
      .wcd {
        width: min(86vw, 440px);
        filter: blur(5px);
        opacity: .68;
      }
      .hero {
        justify-items: center;
        gap: 18px;
      }
      .brand img { width: 56px; height: 56px; }
      .cta { width: min(100%, 280px); }
    }

    @media (prefers-reduced-motion: reduce) {
      .cd-ambient, .wcd-sheen, .wcd-label { animation: none; }
      .cta { transition: none; }
    }
  </style>
</head>
<body>
  <main class="stage">
    <div class="cd-ambient" aria-hidden="true"></div>

    <div class="cd-col" aria-hidden="true">
      <div class="wcd">
        <i class="wcd-sheen"></i>
        <i class="wcd-label"></i>
      </div>
    </div>

    <section class="hero">
      <div class="brand">
        <img src="/icon.svg" alt="Vibe Hai" width="52" height="52" />
        <span class="brand-name">Vibe Hai</span>
      </div>
      <h1>Your music, <span>always in spin.</span></h1>
      <p>Stream millions of tracks, build shared playlists, and download crisp MP3s straight to your device.</p>
      <a class="cta" href="${MAIN_SITE}">
        <span>Open Vibe Hai</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12h14"/><path d="m13 5 7 7-7 7"/>
        </svg>
      </a>
    </section>
  </main>
</body>
</html>`;

// App icon & root route (returns 200 OK for UptimeRobot 24/7 monitoring)
app.get('/icon.svg', (_req, res) => { res.status(200).type('image/svg+xml').send(ICON_SVG); });
app.get('/', (_req, res) => { res.status(200).type('html').send(LANDING_HTML); });
app.head('/', (_req, res) => { res.status(200).end(); });

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'vibe-hai-mp3-worker', pot: potReady, uptime: Math.round(process.uptime()) });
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

function streamYtdlpToMp3(target, q, title, artist, skipTags, extraArgs, useCookies, req, res, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const args = [
      '-f', 'bestaudio/best',
      '--no-playlist',
      '--geo-bypass',
      '--force-ipv4',
      '--socket-timeout', '6',
      '--retries', '1',
      '--extractor-retries', '1',
      '-o', '-',
      ...extraArgs,
    ];
    if (cookiesPath && useCookies) args.push('--cookies', cookiesPath);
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
      clearTimeout(watchdog);
      cleanup();
      resolve({ ok: false, streamed: false, error: (ytdlpErr || ffErr || reason || 'Extraction failed').trim().slice(0, 300) });
    };

    const watchdog = setTimeout(() => {
      failBeforeStream(`Timed out after ${Math.round(timeoutMs / 1000)}s waiting for audio`);
    }, timeoutMs);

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
          clearTimeout(watchdog);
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
    const onClose = () => { clearTimeout(watchdog); cleanup(); if (!settled) { settled = true; resolve({ ok: false, streamed: true, error: 'Client closed' }); } };
    res.on('drain', onDrain);
    req.on('close', onClose);

    ytdlp.on('error', (e) => failBeforeStream(e.message));
    ffmpeg.on('error', (e) => failBeforeStream(e.message));
    ffmpeg.on('close', (code) => {
      clearTimeout(watchdog);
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

function streamUrlToMp3(audioUrl, q, title, artist, skipTags, req, res, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const ffmpeg = spawn('ffmpeg', buildFfmpegArgs(audioUrl, q, title, artist, skipTags));
    let ffErr = '';
    let startedStreaming = false;
    let settled = false;
    let totalBytes = 0;
    const headChunks = [];
    let headBytes = 0;

    const cleanup = () => { try { ffmpeg.kill('SIGKILL'); } catch {} };
    const failEarly = (reason) => {
      if (settled || startedStreaming) return;
      settled = true;
      clearTimeout(watchdog);
      cleanup();
      resolve({ ok: false, streamed: false, error: reason });
    };
    const watchdog = setTimeout(() => failEarly(`Stream timed out after ${Math.round(timeoutMs / 1000)}s`), timeoutMs);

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
          clearTimeout(watchdog);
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
    const onClose = () => { clearTimeout(watchdog); cleanup(); if (!settled) { settled = true; resolve({ ok: false, streamed: true, error: 'Client closed' }); } };
    res.on('drain', onDrain);
    req.on('close', onClose);
    ffmpeg.on('error', (e) => failEarly(e.message));
    ffmpeg.on('close', (code) => {
      clearTimeout(watchdog);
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

  const ytUrl = `https://www.youtube.com/watch?v=${id}`;
  console.log(`[worker] GET /mp3 id=${id} q=${q}k pot=${potReady} title="${title}"`);

  // 1a. Primary: YouTube android_vr/ios skipping webpage fetch (11s fast watchdog)
  const ytFastArgs = ['--extractor-args', 'youtube:player_client=android_vr,ios;player_skip=webpage,configs'];
  if (potReady) ytFastArgs.push('--extractor-args', `youtubepot-bgutilhttp:base_url=${POT_URL}`);

  let ytRes = await streamYtdlpToMp3(ytUrl, q, title, artist, skipTags, ytFastArgs, true, req, res, 11000);
  if (ytRes.ok) {
    console.log(`[worker] Streamed YouTube (fast) id=${id} bytes=${ytRes.bytes}`);
    return;
  }
  if (ytRes.streamed || res.headersSent) return;
  console.warn(`[worker] YouTube fast path failed for ${id}: ${ytRes.error}`);

  // 1b. Primary retry with full bgutil PO Token clients (11s fast watchdog)
  if (potReady) {
    const ytPotArgs = [
      '--extractor-args', 'youtube:player_client=mweb,web_safari,tv',
      '--extractor-args', `youtubepot-bgutilhttp:base_url=${POT_URL}`,
    ];
    ytRes = await streamYtdlpToMp3(ytUrl, q, title, artist, skipTags, ytPotArgs, true, req, res, 11000);
    if (ytRes.ok) {
      console.log(`[worker] Streamed YouTube (PO token) id=${id} bytes=${ytRes.bytes}`);
      return;
    }
    if (ytRes.streamed || res.headersSent) return;
    console.warn(`[worker] YouTube PO-token path failed for ${id}: ${ytRes.error}`);
  }

  // 2–5. Wide-range catalog fallbacks (JioSaavn -> Audius -> HearThis.at -> filtered SoundCloud)
  if (title) {
    const saavnUrl = await findJioSaavnUrl(title, artist, q);
    if (saavnUrl) {
      console.log(`[worker] Trying JioSaavn fallback for id=${id}`);
      const jRes = await streamUrlToMp3(saavnUrl, q, title, artist, skipTags, req, res, 12000);
      if (jRes.ok) { console.log(`[worker] Streamed JioSaavn id=${id} bytes=${jRes.bytes}`); return; }
      if (jRes.streamed || res.headersSent) return;
      console.warn(`[worker] JioSaavn stream failed: ${jRes.error}`);
    }

    const audiusUrl = await findAudiusUrl(title, artist);
    if (audiusUrl) {
      console.log(`[worker] Trying Audius fallback for id=${id}`);
      const aRes = await streamUrlToMp3(audiusUrl, q, title, artist, skipTags, req, res, 12000);
      if (aRes.ok) { console.log(`[worker] Streamed Audius id=${id} bytes=${aRes.bytes}`); return; }
      if (aRes.streamed || res.headersSent) return;
      console.warn(`[worker] Audius stream failed: ${aRes.error}`);
    }

    const hearUrl = await findHearThisUrl(title, artist);
    if (hearUrl) {
      console.log(`[worker] Trying HearThis fallback for id=${id}`);
      const hRes = await streamUrlToMp3(hearUrl, q, title, artist, skipTags, req, res, 12000);
      if (hRes.ok) { console.log(`[worker] Streamed HearThis id=${id} bytes=${hRes.bytes}`); return; }
      if (hRes.streamed || res.headersSent) return;
      console.warn(`[worker] HearThis stream failed: ${hRes.error}`);
    }

    const { query } = cleanQuery(title, artist);
    console.log(`[worker] Trying SoundCloud fallback for "${query}"`);
    const scArgs = ['--match-filter', '!is_live & duration > 45 & duration < 900'];
    const scRes = await streamYtdlpToMp3(`scsearch3:${query}`, q, title, artist, skipTags, scArgs, false, req, res, 14000);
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
