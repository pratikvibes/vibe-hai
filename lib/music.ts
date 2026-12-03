import YouTube from 'youtube-sr';
export type Track = { id: string; title: string; artist: string; thumb: string; duration: number };
export type Line = { t: number; s: string };

/* ---------------- search ----------------
   Servers (Vercel etc.) often get a consent page or a block from YouTube, which made
   some searches fail. So: try youtube-sr (with a consent cookie), retry once, then fall
   back to calling YouTube's own search endpoint directly, then to public Invidious mirrors. */
const cache = new Map<string, { at: number; v: Track[] }>();
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HEAD = { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'SOCS=CAI; CONSENT=YES+1' };

const withTimeout = async <V,>(fn: (signal: AbortSignal) => Promise<V>, ms = 7000): Promise<V> => {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fn(ctl.signal); } finally { clearTimeout(t); }
};
const secs = (txt?: string) => (txt || '').split(':').reverse().reduce((a, p, i) => a + (parseInt(p, 10) || 0) * 60 ** i, 0);
const thumbOf = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

async function viaSr(q: string, limit: number): Promise<Track[]> {
  const r = await withTimeout((signal) => YouTube.search(q, { limit, type: 'video', requestOptions: { headers: HEAD, signal } as any }), 8000);
  return r.filter((x) => x.id).map((x) => ({
    id: x.id as string, title: x.title || '', artist: x.channel?.name || '',
    thumb: x.thumbnail?.url || thumbOf(x.id as string), duration: Math.round((x.duration || 0) / 1000),
  }));
}

async function viaInnerTube(q: string, limit: number): Promise<Track[]> {
  const j: any = await withTimeout(async (signal) => {
    const r = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST', signal, headers: { ...HEAD, 'Content-Type': 'application/json' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20240612.01.00', hl: 'en', gl: 'IN' } }, query: q, params: 'EgIQAQ%3D%3D' }),
    });
    if (!r.ok) throw new Error('innertube ' + r.status);
    return r.json();
  });
  const out: Track[] = [];
  const sections = j?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  for (const sec of sections) for (const it of sec?.itemSectionRenderer?.contents || []) {
    const v = it?.videoRenderer; if (!v?.videoId) continue;
    out.push({
      id: v.videoId, title: (v.title?.runs || []).map((r: any) => r.text).join('') || v.title?.simpleText || '',
      artist: v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || '',
      thumb: thumbOf(v.videoId), duration: secs(v.lengthText?.simpleText),
    });
    if (out.length >= limit) return out;
  }
  return out;
}

const MIRRORS = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.nerdvpn.de'];
async function viaMirror(base: string, q: string, limit: number): Promise<Track[]> {
  const a: any[] = await withTimeout(async (signal) => {
    const r = await fetch(`${base}/api/v1/search?type=video&q=${encodeURIComponent(q)}`, { signal, headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error('mirror ' + r.status); return r.json();
  }, 5000);
  return (Array.isArray(a) ? a : []).filter((x) => x?.videoId).slice(0, limit)
    .map((x) => ({ id: x.videoId, title: x.title || '', artist: x.author || '', thumb: thumbOf(x.videoId), duration: x.lengthSeconds || 0 }));
}

/** Run all of these at the same time; the first one that finds songs wins. */
function firstFound(fns: (() => Promise<Track[]>)[]): Promise<{ v: Track[]; threw: boolean }> {
  return new Promise((resolve) => {
    let left = fns.length, threw = 0;
    if (!left) return resolve({ v: [], threw: false });
    fns.forEach((fn) => fn().then((v) => { if (v.length) resolve({ v, threw: false }); }, () => { threw++; })
      .finally(() => { if (--left === 0) resolve({ v: [], threw: threw === fns.length }); }));
  });
}

/** Looser versions of what was typed, so "something related" always comes back. */
function relaxed(q: string): string[] {
  const base = q.normalize('NFKC').replace(/[\[\](){}|"\u201c\u201d\u2018\u2019.,:;!?*_~`^<>\\/&+-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const lean = base.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  const w = (lean || base).split(' ').filter(Boolean);
  const out = [base, lean, w.slice(0, Math.max(2, Math.ceil(w.length * 0.6))).join(' '), w.slice(0, 2).join(' ')];
  const seen = new Set([q.trim().toLowerCase()]);
  return out.filter((x) => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
}

async function tryAll(q: string, limit: number): Promise<{ v: Track[]; threw: boolean }> {
  const r = await firstFound([() => viaSr(q, limit), () => viaInnerTube(q, limit)]);
  if (r.v.length) return r;
  const m = await firstFound(MIRRORS.map((b) => () => viaMirror(b, q, limit)));
  return m.v.length ? m : { v: [], threw: r.threw && m.threw };
}

export async function searchYT(q: string, limit = 15): Promise<Track[]> {
  const key = `${limit}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  const t0 = Date.now();
  let v: Track[] = [], threw = true;
  const first = await tryAll(q, limit); v = first.v; threw = first.threw;
  if (!v.length) { // nothing for the exact words: search close variations instead of giving up
    for (const alt of relaxed(q)) {
      if (Date.now() - t0 > 18_000) break;
      const r = await tryAll(alt, limit);
      if (!r.threw) threw = false;
      if (r.v.length) { v = r.v; break; }
    }
  }
  if (!v.length) { if (threw) throw new Error('search failed'); return []; }
  if (cache.size > 300) cache.clear();
  cache.set(key, { at: Date.now(), v });
  return v;
}

/** YouTube's own "Mix" (radio) for one video: songs people play after it. Best source for "more like this". */
export async function mixYT(videoId: string, limit = 25): Promise<Track[]> {
  const key = `mix:${videoId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
  const j: any = await withTimeout(async (signal) => {
    const r = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST', signal, headers: { ...HEAD, 'Content-Type': 'application/json' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20240612.01.00', hl: 'en', gl: 'IN' } }, videoId, playlistId: 'RD' + videoId }),
    });
    if (!r.ok) throw new Error('mix ' + r.status);
    return r.json();
  }, 7000);
  const items: any[] = j?.contents?.twoColumnWatchNextResults?.playlist?.playlist?.contents || [];
  const out: Track[] = [];
  for (const it of items) {
    const v = it?.playlistPanelVideoRenderer; if (!v?.videoId || v.videoId === videoId) continue;
    out.push({
      id: v.videoId, title: v.title?.simpleText || (v.title?.runs || []).map((r: any) => r.text).join('') || '',
      artist: v.longBylineText?.runs?.[0]?.text || v.shortBylineText?.runs?.[0]?.text || '',
      thumb: thumbOf(v.videoId), duration: secs(v.lengthText?.simpleText),
    });
    if (out.length >= limit) break;
  }
  if (!out.length) throw new Error('mix empty');
  if (cache.size > 300) cache.clear();
  cache.set(key, { at: Date.now(), v: out });
  return out;
}

/* ---------------- title cleaning (ideas from the Listen-Together repo) ---------------- */
const NOISE = /\b(official\s+music\s+video|official\s+lyric\s+video|official\s+video|official\s+audio|lyric\s+video|lyrics?\s+video|with\s+lyrics|full\s+video\s+song|full\s+audio\s+song|full\s+song|music\s+video|audio\s+only|visuali[sz]er|lyrics?|official|audio|video|4k|uhd|hd|hq|mv)\b/gi;
const PAREN_NOISE = /from\b|official|video|audio|music|lyrics?|visuali[sz]er|hd|hq|4k|m\/?v|remaster|explicit|single|full|song|track|ost|soundtrack|vevo|topic|ft\.?|feat\.?|prod\.?|19\d\d|20\d\d/i;
const FEAT = /\b(?:ft\.?|feat\.?|featuring|prod\.?\s*by)\b[^|\-—–()[\]]*/gi;
export const GENERIC_UPLOADER = /\b(7clouds|lyrics?|vibes?|music|records|entertainment|vevo|t-series|sony|zee|tips|saregama|channel|tv|media|hub|tracks|tunes|chill|nightcore|slowed|radio|worldwide|studios?|label|films?|pictures|company|series)\b/i;

const seg = (s: string) => s
  .replace(/\[[^\]]*\]|【[^】]*】/g, ' ')
  .replace(/\(([^)]*)\)/g, (_m, inner: string) => (PAREN_NOISE.test(inner) || !inner.trim() ? ' ' : ` ${inner} `))
  .replace(FEAT, ' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();

export const clean = seg;
export const cleanArtist = (a: string) => a.replace(/\s*-\s*topic\b/gi, '').replace(/vevo\b/gi, '').replace(/\b(official|music|records|channel)\b/gi, '').replace(/\s+/g, ' ').trim();

/** Ordered { track, artist } guesses for a YouTube title + channel. */
export function candidates(title: string, channel: string) {
  const ch = cleanArtist(channel || '');
  const primary = seg((title || '').split(/\s*(?:\||•|·|\/\/)\s*/)[0] || title || '');
  const dash = primary.split(/\s+[-–—]\s+/).map(seg).filter(Boolean);
  const out: { track: string; artist: string }[] = []; const seen = new Set<string>();
  const push = (track: string, artist: string) => {
    track = track.trim().slice(0, 140); artist = artist.trim().slice(0, 100);
    const k = (track + '::' + artist).toLowerCase(); if (!track || seen.has(k)) return; seen.add(k); out.push({ track, artist });
  };
  const generic = !ch || GENERIC_UPLOADER.test(ch);
  if (dash.length >= 2) {
    const [l, r] = dash; const lc = l.toLowerCase(), rc = r.toLowerCase(), cc = ch.toLowerCase();
    if (cc && (lc.includes(cc) || cc.includes(lc))) { push(r, ch); push(r, l); }
    else if (cc && (rc.includes(cc) || cc.includes(rc))) { push(l, ch); push(l, r); }
    else { push(r, l); push(l, r); if (!generic) { push(r, ch); push(l, ch); } }
    push(r, ''); push(l, '');
  } else if (primary) {
    if (!generic) push(primary, ch);
    push(primary, ''); if (ch) push(primary, ch);
  }
  return out.slice(0, 5);
}

/* ---------------- lyrics (LRCLIB) ---------------- */
type Rec = { trackName?: string; artistName?: string; duration?: number; instrumental?: boolean; plainLyrics?: string | null; syncedLyrics?: string | null };

async function lrc<TT>(path: string, params: Record<string, string>): Promise<TT | null> {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`https://lrclib.net${path}?${new URLSearchParams(params)}`, { headers: { 'User-Agent': 'VibeHai/1.1', Accept: 'application/json' }, signal: ctl.signal });
    return r.ok ? ((await r.json()) as TT) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** "[01:02.34][02:10.00] text" -> sorted [{t, s}]. Handles several stamps per line. */
export function parseLrc(text: string): Line[] {
  const out: Line[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const s = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) {
      const frac = m[3] ? Number('0.' + m[3]) : 0;
      out.push({ t: +m[1] * 60 + +m[2] + frac, s });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

const lyricCache = new Map<string, any>();
const norm = (x: string) => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const toks = (x: string) => norm(x).split(' ').filter((w) => w.length > 1);

/** plain lyrics from a second source when LRCLIB has nothing */
async function ovh(artist: string, track: string): Promise<string | null> {
  if (!artist || !track) return null;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(track)}`, { signal: ctl.signal, headers: { 'User-Agent': 'VibeHai/1.1' } });
    if (!r.ok) return null;
    const t = ((await r.json()) as any)?.lyrics;
    return typeof t === 'string' && t.trim().length > 40 ? t.trim() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

export async function getLyrics(title: string, artist: string, duration = 0) {
  const key = `${title}|${artist}|${Math.round(duration)}`;
  if (lyricCache.has(key)) return lyricCache.get(key);

  const cands = candidates(title, artist);
  const pool: Rec[] = [];
  const add = (x: Rec | Rec[] | null, loose = false) => {
    if (!x) return; const arr = Array.isArray(x) ? x : [x];
    pool.push(...(loose ? arr.map((r) => ({ ...r, __loose: true } as Rec)) : arr));
  };

  // 1) exact lookups with duration are the most accurate for sync
  if (duration > 0) {
    const exact = await Promise.all(cands.slice(0, 3).filter((c) => c.artist).map((c) =>
      lrc<Rec>('/api/get', { track_name: c.track, artist_name: c.artist, duration: String(Math.round(duration)) })));
    exact.forEach((x) => add(x));
  }
  // 2) fuzzy searches
  if (!pool.some((p) => p.syncedLyrics)) {
    const found = await Promise.all([
      ...cands.slice(0, 4).map((c) => lrc<Rec[]>('/api/search', c.artist ? { track_name: c.track, artist_name: c.artist } : { track_name: c.track })),
      lrc<Rec[]>('/api/search', { q: `${cleanArtist(artist)} ${clean(title)}`.trim() }),
    ]);
    found.forEach((x) => add(x));
  }

  const usable0 = () => pool.filter((p) => !p.instrumental && (p.syncedLyrics || p.plainLyrics));

  // 3) nothing yet: try looser wording (title only, first words, each part of "A - B"), keeping only close matches
  if (!usable0().length) {
    const words = clean(title).split(' ').filter(Boolean);
    const parts = (title || '').split(/\s*(?:\||\u2022|\u00b7|\/\/|[-\u2013\u2014])\s*/).map(clean).filter((x) => x.length > 2);
    const qs = [...new Set([clean(title), cands[0]?.track || '', words.slice(0, 4).join(' '), words.slice(0, 2).join(' '), ...parts].map((x) => x.trim()).filter((x) => x.length > 2))].slice(0, 6);
    const loose = await Promise.all(qs.map((q) => lrc<Rec[]>('/api/search', { q })));
    loose.forEach((x) => add(x, true));
  }

  const want = new Set([...toks(title), ...toks(artist)]);
  const close = (p: Rec & { __loose?: boolean }) => {
    if (!p.__loose) return true;
    const rt = toks(p.trackName || ''); if (!rt.length) return false;
    const hit = rt.filter((w) => want.has(w)).length / rt.length;
    const durOk = !duration || !p.duration || Math.abs(p.duration - duration) <= 25;
    return hit >= 0.6 && durOk;
  };
  const usable = usable0().filter(close);
  const gap = (p: Rec) => (duration && p.duration ? Math.abs(p.duration - duration) : 999);
  const score = (p: Rec) => (p.syncedLyrics ? 0 : 1000) + Math.min(gap(p), 500);
  usable.sort((a, b) => score(a) - score(b));
  const best = usable[0];

  const lines = best?.syncedLyrics ? parseLrc(best.syncedLyrics) : [];
  const res: { lines: Line[] | null; plain: string | null } = {
    lines: lines.length > 3 ? lines : null,
    plain: best?.plainLyrics || (best?.syncedLyrics ? lines.map((l) => l.s).join('\n') : null),
  };

  // 4) still nothing: a second lyrics source (plain text, not time-synced)
  if (!res.lines && !res.plain) {
    const tries = cands.filter((c) => c.artist).slice(0, 3);
    for (const c of tries) { const t = await ovh(c.artist, c.track); if (t) { res.plain = t; break; } }
  }

  if (lyricCache.size > 200) lyricCache.clear();
  if (res.lines || res.plain) lyricCache.set(key, res);
  return res;
}

/* ---------------- spotify import ---------------- */
export type SpTrack = { title: string; artist: string };

/** Spotify's own API gives the WHOLE playlist (the public embed page only shows the first ~100). Needs a free app's
    SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in the environment; without them we fall back to the embed page. */
async function spotifyApi(id: string): Promise<{ name: string; tracks: SpTrack[] } | null> {
  const cid = process.env.SPOTIFY_CLIENT_ID, sec = process.env.SPOTIFY_CLIENT_SECRET;
  if (!cid || !sec) return null;
  try {
    const tr = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${cid}:${sec}`).toString('base64') },
      body: 'grant_type=client_credentials',
    });
    if (!tr.ok) return null;
    const token = (await tr.json()).access_token as string;
    const H = { Authorization: 'Bearer ' + token };
    const meta = await fetch(`https://api.spotify.com/v1/playlists/${id}?fields=name`, { headers: H, signal: AbortSignal.timeout(8000) });
    if (!meta.ok) return null;
    const name = (await meta.json()).name as string;
    const tracks: SpTrack[] = [];
    // Spotify renamed /tracks to /items in 2026 (and each entry's `track` to `item`): try the new one, then the old one.
    // For playlists the app owner doesn't own or collaborate on, Spotify now returns no songs here, so we fall back to the embed page.
    for (let off = 0; off < 500; off += 100) {
      let r = await fetch(`https://api.spotify.com/v1/playlists/${id}/items?limit=100&offset=${off}`, { headers: H, signal: AbortSignal.timeout(10000) });
      if (!r.ok) r = await fetch(`https://api.spotify.com/v1/playlists/${id}/tracks?limit=100&offset=${off}`, { headers: H, signal: AbortSignal.timeout(10000) });
      if (!r.ok) break;
      const j: any = await r.json();
      for (const it of j.items || []) { const t = it?.item || it?.track; if (t?.name) tracks.push({ title: t.name, artist: (t.artists || []).map((a: any) => a.name).join(', ') }); }
      if (!j.next) break;
    }
    return tracks.length ? { name, tracks } : null;
  } catch { return null; }
}

/** find an array called trackList anywhere in the embed page data (Spotify moves it around now and then) */
function findTrackList(o: any, depth = 0): { list: any[]; owner: any } | null {
  if (!o || typeof o !== 'object' || depth > 8) return null;
  if (Array.isArray(o.trackList) && o.trackList.length) return { list: o.trackList, owner: o };
  for (const k of Object.keys(o)) { const r = findTrackList(o[k], depth + 1); if (r) return r; }
  return null;
}

export async function spotifyPlaylist(url: string) {
  const m = url.match(/playlist[/:]([A-Za-z0-9]{10,})/);
  if (!m) throw new Error('Paste a Spotify playlist link (it looks like open.spotify.com/playlist/...)');
  const full = await spotifyApi(m[1]);
  if (full) return { ...full, partial: false };

  let html = '';
  try {
    const r = await fetch(`https://open.spotify.com/embed/playlist/${m[1]}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('status ' + r.status);
    html = await r.text();
  } catch (e: any) { throw new Error('Could not reach Spotify (' + (e?.name === 'TimeoutError' ? 'timed out' : e?.message || 'network') + '). Try again, or use "Paste a song list" below.'); }
  const j = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!j) throw new Error('Could not read this playlist (is it public?). You can also use "Paste a song list" below.');
  let data: any; try { data = JSON.parse(j[1]); } catch { throw new Error('Spotify sent an unreadable page. Try again, or use "Paste a song list" below.'); }
  const found = findTrackList(data);
  const e = found?.owner;
  const tracks: SpTrack[] = (found?.list || []).filter((t: any) => t?.title).map((t: any) => ({ title: t.title, artist: t.subtitle || '' }));
  if (!tracks.length) throw new Error('No tracks found. The playlist must be public.');
  return { name: e?.name || data?.props?.pageProps?.state?.data?.entity?.name || 'Spotify import', tracks, partial: tracks.length >= 100 };
}
