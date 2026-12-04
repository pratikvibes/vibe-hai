import { kugouSearch, simpMusic, lrcmux, youtubeCaptions, alignLines, captionShift, plainRows, fillTimes, estimateLines, matchedEnough } from './lyricsDeep';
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

/* ---------------- lyrics: LRCLIB first, then NetEase + QQ Music (synced), then plain text ---------------- */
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

export type LyricsOut = { lines: Line[] | null; plain: string | null; source?: string; shift?: number; sync?: 'captions' | 'captions-only' | 'estimated' };

const lyricCache = new Map<string, LyricsOut>();
const norm = (x: string) => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const toks = (x: string) => norm(x).split(' ').filter((w) => w.length > 1);

/* ---- extra synced sources (no keys needed). Each one is best effort: any failure just means "no result". ---- */
async function getJson(url: string, headers: Record<string, string>, ms = 4500): Promise<any | null> {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: ctl.signal });
    if (!r.ok) return null;
    const t = await r.text();
    try { return JSON.parse(t); } catch { const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } }
  } catch { return null; } finally { clearTimeout(timer); }
}

/** "作词 : someone", "Lyrics by: x" ... credit lines some sources put at the top; they are not sung */
const CREDIT = /^\s*(作词|作曲|编曲|制作人|混音|母带|监制|词|曲|lyrics?|words?|music|composer|composed|arranger|arranged|producer|produced|written)\s*(by)?\s*[:\uFF1A]/i;
const noCredits = (ls: Line[]) => ls.filter((l) => !CREDIT.test(l.s));
const unent = (t: string) => t.replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

type Ext = { source: 'netease' | 'qq' | 'kugou'; name: string; artists: string; duration: number; lrc: () => Promise<string | null> };

async function neteaseSearch(q: string): Promise<Ext[]> {
  const H = { Referer: 'https://music.163.com/' };
  const j = await getJson(`https://music.163.com/api/search/get/web?${new URLSearchParams({ csrf_token: '', hlpretag: '', hlposttag: '', s: q, type: '1', offset: '0', total: 'true', limit: '6' })}`, H);
  return ((j?.result?.songs || []) as any[]).filter((s) => s?.id && s?.name).map((s): Ext => ({
    source: 'netease', name: String(s.name), artists: (s.artists || s.ar || []).map((a: any) => a?.name).filter(Boolean).join(' '),
    duration: Math.round((s.duration || s.dt || 0) / 1000),
    lrc: async () => (await getJson(`https://music.163.com/api/song/lyric?id=${s.id}&lv=1&kv=1&tv=-1`, H))?.lrc?.lyric || null,
  }));
}

async function qqSearch(q: string): Promise<Ext[]> {
  const H = { Referer: 'https://y.qq.com/' };
  const j = await getJson(`https://c.y.qq.com/soso/fcgi-bin/client_search_cp?${new URLSearchParams({ w: q, format: 'json', n: '6', p: '1', cr: '1', g_tk: '5381' })}`, H);
  return ((j?.data?.song?.list || []) as any[]).filter((s) => (s?.songmid || s?.mid) && (s?.songname || s?.name)).map((s): Ext => ({
    source: 'qq', name: String(s.songname || s.name), artists: (s.singer || []).map((a: any) => a?.name).filter(Boolean).join(' '),
    duration: Number(s.interval) || 0,
    lrc: async () => {
      const l = await getJson(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?${new URLSearchParams({ songmid: String(s.songmid || s.mid), format: 'json', nobase64: '1', g_tk: '5381' })}`, H);
      let t: string = typeof l?.lyric === 'string' ? l.lyric : '';
      if (t && !/\[\d+:\d+/.test(t)) { try { t = Buffer.from(t, 'base64').toString('utf8'); } catch {} } // in case it came base64 anyway
      return t ? unent(t) : null;
    },
  }));
}

/** Synced lyrics from NetEase + QQ Music for songs LRCLIB lacks (or only has with a different length).
    A hit must look like the same song (title words, artist, length) before we trust it. */
async function externalLyrics(cands: { track: string; artist: string }[], title: string, artist: string, duration: number, deep = false) {
  // deep = nothing synced was found yet: more wordings, one more source (Kugou) and a wider length tolerance
  const qs = [...new Set([
    ...cands.slice(0, deep ? 4 : 2).map((c) => `${c.artist} ${c.track}`.trim()),
    ...(deep ? [`${cleanArtist(artist)} ${clean(title)}`.trim(), clean(title), cands[0]?.track || ''] : []),
  ].map((x) => x.trim()).filter((x) => x.length > 1))].slice(0, deep ? 6 : 2);
  if (!qs.length && clean(title)) qs.push(clean(title));
  if (!qs.length) return [];
  const all = (await Promise.all(qs.flatMap((q) => [neteaseSearch(q), qqSearch(q), ...(deep ? [kugouSearch(q)] : [])]))).flat();
  const wantT = new Set(toks(title)), wantA = new Set([...toks(cleanArtist(artist)), ...toks(title)]);
  const ct = norm(clean(title)), seen = new Set<string>();
  const ok = all.filter((e) => {
    const k = `${e.source}|${e.name}|${e.artists}|${e.duration}`; if (seen.has(k)) return false; seen.add(k);
    const rt = toks(e.name), nm = norm(e.name);
    const nameOk = (rt.length && rt.filter((w) => wantT.has(w)).length / rt.length >= 0.6) || (nm.length > 2 && ct.length > 2 && (ct.includes(nm) || nm.includes(ct)));
    const durGap = duration && e.duration ? Math.abs(e.duration - duration) : 999;
    const artOk = !e.artists || toks(e.artists).some((w) => wantA.has(w)) || durGap <= 3; // same length within 3 s is a strong sign
    return nameOk && artOk && (durGap === 999 || durGap <= (deep ? 25 : 15));
  });
  const rank = (e: Ext) => (duration && e.duration ? Math.abs(e.duration - duration) : 20);
  const top = ok.sort((a, b) => rank(a) - rank(b)).slice(0, deep ? 6 : 4);
  const got = await Promise.all(top.map(async (e) => {
    const raw = await e.lrc(); if (!raw) return null;
    const lines = noCredits(parseLrc(raw)); if (lines.length <= 3) return null;
    return { lines, source: e.source as string, dur: e.duration, gap: rank(e) };
  }));
  return got.filter((x): x is { lines: Line[]; source: string; dur: number; gap: number } => !!x);
}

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

export async function getLyrics(title: string, artist: string, duration = 0, videoId = ''): Promise<LyricsOut> {
  const key = `${title}|${artist}|${Math.round(duration)}|${videoId}`;
  if (lyricCache.has(key)) return lyricCache.get(key)!;
  const capsP = videoId ? youtubeCaptions(videoId) : Promise.resolve<Line[] | null>(null); // runs alongside the lookups below; the video's own caption timing

  const cands = candidates(title, artist);
  // two more synced sources found by research, started now so they run while LRCLIB is being asked
  const simpP = videoId ? simpMusic(videoId, duration) : Promise.resolve(null);
  const muxP = lrcmux(cands.find((c) => c.artist)?.artist || '', cands[0]?.track || clean(title), duration);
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

  // A synced file whose last line is later than the video itself is from a longer version: its timing can't be right.
  const fits = (ls: Line[]) => !duration || !ls.length || ls[ls.length - 1].t <= duration + 8;
  const all = best?.syncedLyrics ? parseLrc(best.syncedLyrics) : [];
  const own = all.length > 3 && fits(all) ? all : null;
  let plain: string | null = best?.plainLyrics || (all.length ? all.map((l) => l.s).join('\n') : null);
  let chosen: { lines: Line[] | null; source: string; dur: number } = { lines: own, source: 'lrclib', dur: best?.duration || 0 };
  const ownGap = own && best ? gap(best) : Infinity;

  // 3b) LRCLIB has no synced lyrics, or only a version whose length differs from this video: ask NetEase + QQ Music
  if (!chosen.lines || (duration > 0 && ownGap > 5)) {
    const extra = (await Promise.all([simpP, muxP])).flatMap((r) => {
      if (!r) return [];
      const lines = noCredits(parseLrc(r.lrc)); if (lines.length <= 3) return [];
      return [{ lines, source: r.source, dur: r.dur, gap: r.dur && duration ? Math.abs(r.dur - duration) : 6 }]; // lrcmux gives no length: treated as a middling match
    });
    const ext = [...extra, ...(await externalLyrics(cands, title, artist, duration, !chosen.lines))].filter((x) => fits(x.lines)).sort((a, b) => a.gap - b.gap)[0];
    if (ext && (!chosen.lines || ext.gap + 2 < ownGap)) {
      chosen = { lines: ext.lines, source: ext.source, dur: ext.dur };
      if (!plain) plain = ext.lines.map((l) => l.s).filter(Boolean).join('\n');
    }
  }

  // The lyric file's song is shorter than this video by a few seconds: almost always an intro, so start the words later.
  let shift = 0;
  if (chosen.lines && duration > 0 && chosen.dur > 0) { const d = duration - chosen.dur; if (d >= 3 && d <= 40) shift = -Math.round(d * 10) / 10; }

  // A synced file from another source, or from a version whose length differs: check its timing against the video's captions
  if (chosen.lines && (chosen.source !== 'lrclib' || ownGap > 2)) {
    const caps = await capsP;
    const cs = caps ? captionShift(chosen.lines, caps) : null;
    if (cs !== null) shift = cs;
  }

  const res: LyricsOut = { lines: chosen.lines, plain, source: chosen.lines || plain ? chosen.source : undefined, shift: shift || undefined };

  // 4) still nothing: plain (not time-synced) text from another source
  if (!res.lines && !res.plain) {
    const tries = cands.filter((c) => c.artist).slice(0, 3);
    for (const c of tries) { const t = await ovh(c.artist, c.track); if (t) { res.plain = t; res.source = 'lyrics.ovh'; break; } }
  }

  // 5) words but no timing: line them up with the video's own captions, else spread them over the song
  if (!res.lines && res.plain) {
    const rows = plainRows(res.plain), caps = await capsP;
    if (caps && rows.length >= 4) {
      const ts = alignLines(rows.map((r) => r.s), caps);
      if (matchedEnough(ts)) { const ls = fillTimes(rows, ts, duration); if (ls.length) { res.lines = ls; res.sync = 'captions'; } }
    }
    if (!res.lines) { const ls = estimateLines(res.plain, duration); if (ls) { res.lines = ls; res.sync = 'estimated'; } }
  }

  // 6) no lyrics anywhere: the captions themselves (auto-captions can contain mistakes, but they are timed)
  if (!res.lines && !res.plain) {
    const caps = await capsP;
    if (caps && caps.length >= 8) { res.lines = caps; res.plain = caps.map((c) => c.s).join('\n'); res.source = 'youtube'; res.sync = 'captions-only'; }
  }

  if (lyricCache.size > 200) lyricCache.clear();
  if ((res.lines || res.plain) && res.sync !== 'estimated') lyricCache.set(key, res);
  return res;
}

/* ---------------- spotify import ---------------- */
export type SpTrack = { title: string; artist: string };

/** Spotify lists a playlist's images biggest first (640, 300, 60). Take the smallest one that is still at least 300px wide
    (plenty for our 360px cover) so we download as little as possible; otherwise the biggest. Accepts both the Web API shape
    ([{url,width}]) and the embed-page shape ({sources:[{url,width}]}). */
function pickImage(arr: any): string | null {
  const list = (Array.isArray(arr) ? arr : arr?.sources || []).filter((i: any) => typeof i?.url === 'string' && i.url.startsWith('https://'));
  if (!list.length) return null;
  const big = list.filter((i: any) => (i.width || 0) >= 300).sort((a: any, b: any) => a.width - b.width);
  return (big[0] || list.slice().sort((a: any, b: any) => (b.width || 0) - (a.width || 0))[0]).url;
}

/** the playlist's own picture from the embed page data (direct keys of the playlist only, never a song's art) */
function embedCover(...owners: any[]): string | null {
  for (const o of owners) {
    if (!o || typeof o !== 'object') continue;
    const u = pickImage(o.coverArt) || pickImage(o.images) || pickImage(o.image) || pickImage(o.visualIdentity?.image);
    if (u) return u;
  }
  return null;
}

/** Download a Spotify cover on the server (the browser may not read Spotify's image host directly) and hand it back as a
    data URL. Only Spotify's own image hosts are allowed, images only, 3 MB at most. Returns null on any problem: a missing
    cover must never break an import. */
export async function fetchSpotifyCover(url: string | null): Promise<string | null> {
  try {
    if (!url) return null;
    const u = new URL(url);
    const okHost = u.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/i.test(u.hostname);
    if (!okHost) return null;
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return null;
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || buf.length > 3 * 1024 * 1024) return null;
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch { return null; }
}

/** Spotify's own API gives the WHOLE playlist (the public embed page only shows the first ~100). Needs a free app's
    SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in the environment; without them we fall back to the embed page. */
async function spotifyApi(id: string): Promise<{ name: string; tracks: SpTrack[]; coverUrl: string | null } | null> {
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
    const meta = await fetch(`https://api.spotify.com/v1/playlists/${id}?fields=name,images`, { headers: H, signal: AbortSignal.timeout(8000) });
    if (!meta.ok) return null;
    const mj: any = await meta.json();
    const name = mj.name as string;
    const coverUrl = pickImage(mj.images);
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
    return tracks.length ? { name, tracks, coverUrl } : null;
  } catch { return null; }
}

/** find an array called trackList anywhere in the embed page data (Spotify moves it around now and then) */
function findTrackList(o: any, depth = 0): { list: any[]; owner: any } | null {
  if (!o || typeof o !== 'object' || depth > 8) return null;
  if (Array.isArray(o.trackList) && o.trackList.length) return { list: o.trackList, owner: o };
  for (const k of Object.keys(o)) { const r = findTrackList(o[k], depth + 1); if (r) return r; }
  return null;
}

/** Spotify's public oEmbed gives the playlist's real title and picture with no keys, so it is the most dependable
    source for the name (the embed page layout changes from time to time). Never throws. */
async function spotifyOembed(id: string): Promise<{ name: string | null; thumb: string | null }> {
  try {
    const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent('https://open.spotify.com/playlist/' + id)}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) return { name: null, thumb: null };
    const j: any = await r.json();
    return { name: goodName(j?.title), thumb: typeof j?.thumbnail_url === 'string' ? j.thumbnail_url : null };
  } catch { return { name: null, thumb: null }; }
}

/** A usable playlist name, or null: drops Spotify's generic page titles and the " | Spotify" / "playlist by X" tails. */
function goodName(v: any): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').replace(/\s*[|\u2013\u2014-]\s*(playlist by .*|spotify)$/i, '').trim();
  return t && !/^(spotify|spotify embed|spotify - web player|web player|playlist)$/i.test(t) ? t.slice(0, 60) : null;
}

export async function spotifyPlaylist(url: string) {
  const m = url.match(/playlist[/:]([A-Za-z0-9]{10,})/);
  if (!m) throw new Error('Paste a Spotify playlist link (it looks like open.spotify.com/playlist/...)');
  const meta = spotifyOembed(m[1]);   // starts now, so the name costs no extra waiting
  const full = await spotifyApi(m[1]);
  if (full) { const o = await meta; return { ...full, name: o.name || goodName(full.name) || 'Spotify import', coverUrl: full.coverUrl || o.thumb, partial: false }; }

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
  const entity = data?.props?.pageProps?.state?.data?.entity;
  const o = await meta;
  const og = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i)?.[1] || html.match(/<title>([^<]*)<\/title>/i)?.[1];
  const name = o.name || goodName(entity?.name) || goodName(e?.name) || goodName(entity?.title) || goodName(e?.title) || goodName(og?.replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"')) || 'Spotify import';
  return { name, tracks, partial: tracks.length >= 100, coverUrl: embedCover(entity, e) || o.thumb };
}
