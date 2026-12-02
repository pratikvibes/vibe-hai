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
async function viaMirrors(q: string, limit: number): Promise<Track[]> {
  for (const base of MIRRORS) {
    try {
      const a: any[] = await withTimeout(async (signal) => {
        const r = await fetch(`${base}/api/v1/search?type=video&q=${encodeURIComponent(q)}`, { signal, headers: { 'User-Agent': UA } });
        if (!r.ok) throw new Error('mirror ' + r.status); return r.json();
      }, 5000);
      const v = (Array.isArray(a) ? a : []).filter((x) => x?.videoId).slice(0, limit)
        .map((x) => ({ id: x.videoId, title: x.title || '', artist: x.author || '', thumb: thumbOf(x.videoId), duration: x.lengthSeconds || 0 }));
      if (v.length) return v;
    } catch { /* try the next mirror */ }
  }
  return [];
}

export async function searchYT(q: string, limit = 15): Promise<Track[]> {
  const key = `${limit}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  let v: Track[] = [];
  for (const attempt of [() => viaSr(q, limit), () => viaSr(q, limit), () => viaInnerTube(q, limit), () => viaMirrors(q, limit)]) {
    try { v = await attempt(); } catch { v = []; }
    if (v.length) break;
  }
  if (!v.length) throw new Error('search failed');
  if (cache.size > 300) cache.clear();
  cache.set(key, { at: Date.now(), v });
  return v;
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
export async function getLyrics(title: string, artist: string, duration = 0) {
  const key = `${title}|${artist}|${Math.round(duration)}`;
  if (lyricCache.has(key)) return lyricCache.get(key);

  const cands = candidates(title, artist);
  const pool: Rec[] = [];
  const add = (x: Rec | Rec[] | null) => { if (x) pool.push(...(Array.isArray(x) ? x : [x])); };

  // 1) exact lookups with duration are the most accurate for sync
  if (duration > 0) {
    const exact = await Promise.all(cands.slice(0, 3).filter((c) => c.artist).map((c) =>
      lrc<Rec>('/api/get', { track_name: c.track, artist_name: c.artist, duration: String(Math.round(duration)) })));
    exact.forEach(add);
  }
  // 2) fuzzy searches
  if (!pool.some((p) => p.syncedLyrics)) {
    const found = await Promise.all([
      ...cands.slice(0, 4).map((c) => lrc<Rec[]>('/api/search', c.artist ? { track_name: c.track, artist_name: c.artist } : { track_name: c.track })),
      lrc<Rec[]>('/api/search', { q: `${cleanArtist(artist)} ${clean(title)}`.trim() }),
    ]);
    found.forEach(add);
  }

  const usable = pool.filter((p) => !p.instrumental && (p.syncedLyrics || p.plainLyrics));
  const gap = (p: Rec) => (duration && p.duration ? Math.abs(p.duration - duration) : 999);
  const score = (p: Rec) => (p.syncedLyrics ? 0 : 1000) + Math.min(gap(p), 500);
  usable.sort((a, b) => score(a) - score(b));
  const best = usable[0];

  const lines = best?.syncedLyrics ? parseLrc(best.syncedLyrics) : [];
  const res = {
    lines: lines.length > 3 ? lines : null,
    plain: best?.plainLyrics || (best?.syncedLyrics ? lines.map((l) => l.s).join('\n') : null),
  };
  if (lyricCache.size > 200) lyricCache.clear();
  if (res.lines || res.plain) lyricCache.set(key, res);
  return res;
}

/* ---------------- spotify import ---------------- */
export async function spotifyPlaylist(url: string) {
  const m = url.match(/playlist\/([A-Za-z0-9]+)/);
  if (!m) throw new Error('Paste a Spotify playlist link');
  const html = await (await fetch(`https://open.spotify.com/embed/playlist/${m[1]}`, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
  const j = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!j) throw new Error('Could not read this playlist (is it public?)');
  const e = JSON.parse(j[1])?.props?.pageProps?.state?.data?.entity;
  const tracks = (e?.trackList || []).map((t: any) => ({ title: t.title, artist: t.subtitle }));
  if (!tracks.length) throw new Error('No tracks found. The playlist must be public.');
  return { name: e?.name || 'Spotify import', tracks };
}
