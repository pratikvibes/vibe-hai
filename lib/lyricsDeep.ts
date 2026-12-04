/* Deep lyric sync: everything that runs when the normal sources (LRCLIB, NetEase, QQ) have no well-timed lyrics.
     1. kugouSearch      one more synced source, keyless
     2. youtubeCaptions  the video's own captions. BEST EFFORT ONLY: in 2026 YouTube hands out empty caption files to servers
                       without a "PO token" (and blocks datacenter IPs), so on Vercel this often returns nothing.
     3. alignLines       lines up plain lyrics (or checks synced ones) against those captions, token by token
     4. estimateLines    last resort: spread the words over the song so something always scrolls
   Every network function is best effort and never throws: a failure just means "no result".
   This file does not import lib/music.ts (music.ts imports this one). */

export type Line = { t: number; s: string };
export type Ext = { source: string; name: string; artists: string; duration: number; lrc: () => Promise<string | null> };

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function getJ(url: string, headers: Record<string, string> = {}, ms = 4500): Promise<any | null> {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: ctl.signal });
    if (!r.ok) return null;
    const t = await r.text();
    try { return JSON.parse(t); } catch { const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } }
  } catch { return null; } finally { clearTimeout(timer); }
}

/* ---------------- text helpers ---------------- */
const norm = (x: string) => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
/** words for matching; Chinese / Japanese / Korean have no spaces, so each character is one unit */
export const atoms = (x: string): string[] => {
  const out: string[] = [];
  for (const w of norm(x).split(' ')) { if (!w) continue; if (CJK.test(w)) out.push(...Array.from(w)); else out.push(w); }
  return out;
};
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* ---------------- 0) crowd + aggregator sources found by research ---------------- */
export type RawLrc = { lrc: string; dur: number; source: string };
const STAMPS = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g;
const hasLrc = (t: unknown): t is string => typeof t === 'string' && (t.match(STAMPS)?.length || 0) >= 4;

/** SimpMusic: community lyrics indexed by YouTube video id, so it matches this exact video (live cuts, remixes, Indian
    songs under odd titles). GET https://api-lyrics.simpmusic.org/v1/{videoId} -> { data: [{ syncedLyrics, plainLyric, durationSeconds, vote }] }.
    Entries can be translations or another cut, so a length check is applied and the best-voted wins. */
export async function simpMusic(videoId: string, duration: number): Promise<RawLrc | null> {
  if (!/^[\w-]{11}$/.test(videoId)) return null;
  const j = await getJ(`https://api-lyrics.simpmusic.org/v1/${videoId}`, { 'User-Agent': 'SimpMusicLyrics/1.0' });
  const arr: any[] = Array.isArray(j?.data) ? j.data : j?.data && typeof j.data === 'object' ? [j.data] : [];
  const ok = arr.filter((e) => hasLrc(e?.syncedLyrics)).map((e) => ({ e, gap: duration && e.durationSeconds ? Math.abs(Number(e.durationSeconds) - duration) : 5 }))
    .filter((x) => x.gap <= 12).sort((a, b) => a.gap - b.gap || (Number(b.e.vote) || 0) - (Number(a.e.vote) || 0));
  return ok.length ? { lrc: ok[0].e.syncedLyrics, dur: Number(ok[0].e.durationSeconds) || 0, source: 'simpmusic' } : null;
}

/** lrcmux: a free aggregator (Deezer, KuGou, YouTube Music, NetEase, Musixmatch, LRCLIB ...), no key.
    GET https://api.lrcmux.dev/get?artist=&title=&album=&duration= (the call beets uses). I could not read its response
    format, so this accepts plain LRC text or JSON and takes the first LRC-looking string anywhere in it. */
export async function lrcmux(artist: string, title: string, duration: number): Promise<RawLrc | null> {
  if (!title) return null;
  const q = new URLSearchParams({ title }); if (artist) q.set('artist', artist); if (duration > 0) q.set('duration', String(Math.round(duration)));
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(`https://api.lrcmux.dev/get?${q}`, { signal: ctl.signal, headers: { 'User-Agent': 'VibeHai/1.2 (personal music player; synced lyrics lookup)', Accept: 'application/json, text/plain' } });
    if (!r.ok) return null;
    const t = await r.text();
    if (!t.trim().startsWith('{') && !t.trim().startsWith('[')) return hasLrc(t) ? { lrc: t, dur: 0, source: 'lrcmux' } : null;
    let found = '', dur = 0;
    const walk = (v: any, d = 0) => {
      if (d > 5 || v == null) return;
      if (typeof v === 'string') { if (hasLrc(v) && v.length > found.length) found = v; return; }
      if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
      if (typeof v === 'object') { if (!dur && Number(v.duration) > 0) dur = Number(v.duration) > 2000 ? Number(v.duration) / 1000 : Number(v.duration); Object.values(v).forEach((x) => walk(x, d + 1)); }
    };
    try { walk(JSON.parse(t)); } catch { return null; }
    return found ? { lrc: found, dur: Math.round(dur), source: 'lrcmux' } : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/* ---------------- 1) Kugou ---------------- */
export async function kugouSearch(q: string): Promise<Ext[]> {
  const j = await getJ(`https://mobilecdn.kugou.com/api/v3/search/song?${new URLSearchParams({ format: 'json', keyword: q, page: '1', pagesize: '6', showtype: '1' })}`);
  return ((j?.data?.info || []) as any[]).filter((s) => s?.hash && s?.songname).map((s): Ext => {
    const singer = String(s.singername || '').replace(/\u3001/g, ' ');
    let name = String(s.songname);
    const m = name.match(/^(.+?)\s+-\s+(.+)$/); // Kugou often names songs "Artist - Title"
    if (m && singer && norm(m[1]).split(' ').some((w) => norm(singer).includes(w))) name = m[2];
    const dur = Number(s.duration) || 0;
    return {
      source: 'kugou', name, artists: singer, duration: dur,
      lrc: async () => {
        const c = await getJ(`https://lyrics.kugou.com/search?${new URLSearchParams({ ver: '1', man: 'yes', client: 'pc', keyword: `${singer} - ${s.songname}`, duration: String(dur * 1000), hash: String(s.hash) })}`);
        const cand = c?.candidates?.[0]; if (!cand?.id || !cand?.accesskey) return null;
        const d = await getJ(`https://lyrics.kugou.com/download?${new URLSearchParams({ ver: '1', client: 'pc', id: String(cand.id), accesskey: String(cand.accesskey), fmt: 'lrc', charset: 'utf8' })}`);
        if (typeof d?.content !== 'string' || !d.content) return null;
        try { return Buffer.from(d.content, 'base64').toString('utf8').replace(/^\uFEFF/, ''); } catch { return null; }
      },
    };
  });
}

/* ---------------- 2) YouTube captions ---------------- */
const NOT_WORDS = /^[\s\[\(]*(music|applause|laughter|singing|instrumental|intro|outro|cheering|silence)[\s\]\)]*$/i;

/** Timed caption lines of one video (manual captions first, then auto-generated). null when there are none or YouTube refuses. */
export async function youtubeCaptions(videoId: string): Promise<Line[] | null> {
  if (!/^[\w-]{11}$/.test(videoId)) return null;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 6500);
  try {
    const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip', 'X-YouTube-Client-Name': '3', 'X-YouTube-Client-Version': '19.09.37' },
      body: JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'en', gl: 'US' } }, videoId, contentCheckOk: true, racyCheckOk: true }),
    });
    if (!r.ok) return null;
    const tracks: any[] = ((await r.json()) as any)?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const tr = tracks.find((t) => t?.baseUrl && t.kind !== 'asr') || tracks.find((t) => t?.baseUrl);
    if (!tr) return null;
    const u = new URL(tr.baseUrl); u.searchParams.set('fmt', 'json3');
    const cr = await fetch(u.toString(), { signal: ctl.signal, headers: { 'User-Agent': UA } });
    if (!cr.ok) return null;
    const events: any[] = ((await cr.json()) as any)?.events || [];
    const out: Line[] = [];
    for (const ev of events) {
      if (!Array.isArray(ev?.segs)) continue;
      const s = ev.segs.map((g: any) => g?.utf8 || '').join('').replace(/[\u266a\u266b]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!s || NOT_WORDS.test(s)) continue;
      const t = (Number(ev.tStartMs) || 0) / 1000;
      if (out.length && out[out.length - 1].s === s) continue;
      out.push({ t, s });
    }
    return out.length >= 4 ? out : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/* ---------------- 3) align lyric lines to caption timing ---------------- */
/** For each lyric line, the time (seconds) it is heard in the captions, or null when it could not be matched.
    Longest common subsequence over words: it keeps the order of the song, so a repeated chorus cannot jump around. */
export function alignLines(lines: string[], caps: Line[]): (number | null)[] {
  const none = lines.map(() => null as number | null);
  const L: { w: string; li: number; k: number }[] = [];
  lines.forEach((s, li) => atoms(s).forEach((w, k) => L.push({ w, li, k })));
  const C: { w: string; t: number }[] = [];
  caps.forEach((c, i) => {
    const ws = atoms(c.s); if (!ws.length) return;
    const end = Math.min(i + 1 < caps.length ? caps[i + 1].t : c.t + 4, c.t + 6);
    const step = Math.min(0.3, Math.max(0.4, end - c.t) / ws.length); // a sung word takes about 0.3 s; never spread past the caption itself
    ws.forEach((w, k) => C.push({ w, t: c.t + step * k }));
  });
  const n = L.length, m = C.length;
  if (n < 8 || m < 8 || n * m > 4_000_000) return none;

  const W = m + 1, dp = new Uint16Array((n + 1) * W);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    dp[i * W + j] = L[i - 1].w === C[j - 1].w ? dp[(i - 1) * W + j - 1] + 1 : Math.max(dp[(i - 1) * W + j], dp[i * W + j - 1]);

  const hit: (number | null)[] = new Array(n).fill(null);
  for (let i = n, j = m; i > 0 && j > 0;) {
    if (L[i - 1].w === C[j - 1].w && dp[i * W + j] === dp[(i - 1) * W + j - 1] + 1) { hit[i - 1] = C[j - 1].t; i--; j--; }
    else if (dp[(i - 1) * W + j] >= dp[i * W + j - 1]) i--; else j--;
  }

  const per: number[][] = lines.map(() => []), cnt = lines.map(() => 0);
  L.forEach((tok, idx) => { cnt[tok.li]++; const t = hit[idx]; if (t !== null) per[tok.li].push(t - tok.k * 0.3); }); // 0.3 s per word before the matched one
  const res = none.slice(); let last = -1;
  for (let li = 0; li < lines.length; li++) {
    const p = per[li]; if (!cnt[li] || !p.length) continue;
    if (p.length / cnt[li] < 0.4 || (cnt[li] > 2 && p.length < 2)) continue;   // too little of the line was heard
    if (Math.max(...p) - Math.min(...p) > 8) continue;                         // matches scattered over the song: not trustworthy
    const t = Math.max(0, median(p));
    if (t < last) continue; last = t;                                          // the song only moves forward
    res[li] = t;
  }
  return res;
}

/** how far (seconds) the lyric lines must move so they match the video's captions; null = could not be checked.
    Uses the middle of many lines, so a few bad matches do not matter. Use as `offset` (negative = words later). */
export function captionShift(lines: Line[], caps: Line[]): number | null {
  const ts = alignLines(lines.map((l) => l.s), caps);
  const d: number[] = []; ts.forEach((t, i) => { if (t !== null) d.push(t - lines[i].t); });
  if (d.length < 6) return null;
  const md = median(d), mad = median(d.map((x) => Math.abs(x - md)));
  if (mad > 1.5) return null;
  return Math.abs(md) < 1.5 ? 0 : -Math.round(md * 10) / 10;
}

/* ---------------- plain text -> timed lines ---------------- */
export type Row = { s: string; gap: boolean };
/** non-empty lines of a plain lyric; `gap` marks the first line after a blank line (a pause between verses) */
export function plainRows(plain: string): Row[] {
  const out: Row[] = []; let gap = false;
  for (const raw of plain.split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || /^\[[^\]]*\]$/.test(s)) { gap = out.length > 0; continue; } // blank line or a [Chorus] tag
    out.push({ s, gap }); gap = false;
  }
  return out.slice(0, 400);
}
const dur = (r: Row) => Math.max(1.6, r.s.length * 0.075) + (r.gap ? 1.5 : 0);

/** matched lines keep their caption time, the lines in between share the gap by their length */
export function fillTimes(rows: Row[], times: (number | null)[], duration: number): Line[] {
  const n = rows.length, t = times.slice();
  const anchors = t.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
  if (!anchors.length) return [];
  const first = anchors[0], last = anchors[anchors.length - 1];
  for (let i = first - 1; i >= 0; i--) t[i] = Math.max(0, (t[i + 1] as number) - dur(rows[i]));
  for (let i = last + 1; i < n; i++) t[i] = (t[i - 1] as number) + dur(rows[i - 1]);
  for (let a = 0; a + 1 < anchors.length; a++) {
    const x = anchors[a], y = anchors[a + 1]; if (y - x <= 1) continue;
    let tot = 0; for (let k = x; k < y; k++) tot += dur(rows[k]);
    let acc = 0; for (let k = x + 1; k < y; k++) { acc += dur(rows[k - 1]); t[k] = (t[x] as number) + ((t[y] as number) - (t[x] as number)) * (acc / tot); }
  }
  let prev = 0;
  return rows.map((r, i) => { let v = Math.max(prev, t[i] as number); if (duration > 0) v = Math.min(v, duration - 0.5); prev = v; return { t: Math.round(v * 100) / 100, s: r.s }; });
}

/* ---------------- 4) last resort ---------------- */
/** No timing anywhere: spread the lines over the song (intro and outro left empty, longer lines get more time).
    Not exact, but it scrolls in roughly the right place and the Sync button can lock it on. */
export function estimateLines(plain: string, duration: number): Line[] | null {
  const rows = plainRows(plain);
  if (rows.length < 4 || !(duration >= 60)) return null;
  const start = Math.min(22, Math.max(5, duration * 0.07)), end = duration - Math.min(16, Math.max(4, duration * 0.06));
  if (end - start < 20) return null;
  const total = rows.reduce((a, r) => a + dur(r), 0);
  let acc = 0;
  return rows.map((r) => { const t = start + ((end - start) * acc) / total; acc += dur(r); return { t: Math.round(t * 100) / 100, s: r.s }; });
}

/** enough lines matched to trust the alignment */
export const matchedEnough = (ts: (number | null)[]) => { const k = ts.filter((x) => x !== null).length; return k >= 3 && k >= ts.length * 0.3; };
