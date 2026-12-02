/* Taste helpers for the automatic queue. No imports on purpose, so this file is easy to test.

   Why this exists: YouTube titles come in many shapes
     "Artist - Song (Official Video)"
     "Song (Lyrical Song) - Artist | Composer | Lyricist"
     "Song | Film | Singer"
   and the uploader is often a lyrics channel, not the singer. artistsOf() works out the real
   singer from those shapes, so the queue can keep one artist from flooding the list. */

const SEP = /\s*(?:\||•|·|｜|\/\/)\s*/;
const NOISE = /\b(official|lyrical?|lyrics?|video|audio|song|songs|full|hd|hq|4k|mv|m\/v|music|visuali[sz]er|remaster(?:ed)?|explicit|single|ost|soundtrack|version|from|movie|film|new|latest|hit|romantic|sad|jukebox|status|reel|shorts?|live)\b/i;
const GENERIC_CH = /\b(7clouds|lyrics?|lyrical|vibes?|music|records?|entertainment|vevo|t-?series|sony|zee|tips|saregama|channel|tv|media|hub|tracks|tunes|chill|nightcore|slowed|radio|worldwide|studios?|labels?|films?|pictures|company|series|melody|corner|songs?|hits?|beats?|world|sounds?|station|nation|network|digital|originals?|productions?|covers?|mashups?|status|reels?|shorts|lofi|lo-fi)\b/i;
const LOWER_OK = new Set(['de', 'la', 'van', 'von', 'the', 'of', 'bin', 'al', 'el', 'and', 'x']);

const tidy = (s: string) => s
  .replace(/[\u2026]+|\.{3,}/g, ' ')
  .replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)/g, ' ')
  .replace(/^[\s"'“”‘’\-–—:]+|[\s"'“”‘’\-–—:]+$/g, '')
  .replace(/\s+/g, ' ')
  .trim();

/** "TheWeekndVEVO" -> "TheWeeknd", "SB Melody Corner" -> "" (a label or lyrics channel, not a singer) */
export function channelArtist(channel = ''): string {
  const c = tidy(channel.replace(/\s*-\s*topic\b/gi, '').replace(/vevo\b/gi, '').replace(/\bofficial\b/gi, ''));
  return !c || GENERIC_CH.test(c) ? '' : c;
}

/** Looks like a person or band name: 1-4 words, capitalised, no digits, no title words. */
function nameLike(s: string): boolean {
  if (!s || s.length < 2 || s.length > 34 || /\d/.test(s) || NOISE.test(s)) return false;
  const w = s.split(' ');
  if (w.length > 4) return false;
  return w.every((x) => { const c = x[0]; return !!c && /\p{L}|&|\./u.test(c) && (c === c.toUpperCase() || LOWER_OK.has(x.toLowerCase())); });
}

/** "A, B & C ft. D" -> ["A","B","C","D"] */
const split = (s: string) => tidy(s).split(/\s*(?:,|&|×|\bx\b|\band\b|\bwith\b|\bft\.?|\bfeat\.?|\bfeaturing\b)\s*/i).map(tidy).filter(Boolean);

/** Best guesses for the real artist(s) of a YouTube result, most likely first. */
export function artistsOf(title = '', channel = ''): string[] {
  const out: string[] = [];
  const add = (a: string) => { a = tidy(a); if (a && nameLike(a) && !out.some((x) => x.toLowerCase() === a.toLowerCase())) out.push(a); };
  const ch = channelArtist(channel);
  const segs = title.split(SEP).map((s) => s.trim()).filter(Boolean);
  const main = segs[0] || '', rest = segs.slice(1);
  const dash = main.split(/\s+[-–—]\s+/).map((s) => s.trim()).filter(Boolean);

  if (dash.length >= 2) {
    const [L, R] = dash;
    const trackish = (s: string) => /[(\[]/.test(s) || NOISE.test(s);
    const hit = (a: string) => !!ch && (a.toLowerCase().includes(ch.toLowerCase()) || ch.toLowerCase().includes(tidy(a).toLowerCase()));
    let side = L;
    if (hit(L)) side = L;
    else if (hit(R)) side = R;
    else if (trackish(L) && !trackish(R)) side = R;            // "Song (Lyrical Song) - Artist"
    else if (trackish(R) && !trackish(L)) side = L;            // "Artist - Song (Official Video)"
    else if (rest.length) side = R;                            // "Song - Artist | Composer"
    split(side).forEach(add);
  } else if (ch) add(ch);

  for (const r of rest) { if (out.length >= 3) break; split(r).forEach((n) => { if (out.length < 3) add(n); }); }
  if (!out.length && ch) add(ch);
  return out.slice(0, 3);
}

/** Lower-case key for "same artist" checks. */
export const artistKey = (title: string, channel: string) => (artistsOf(title, channel)[0] || channel || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/* ---------------- taste profile ---------------- */
export type Row = { id: string; title: string; artist?: string | null };
export type Taste = { id: string; title: string; artist: string; w: number }[];

/** Mix likes, most played and latest plays into one weighted list (heavier = more "you"). */
export function buildTaste(likes: Row[], top: (Row & { c?: number })[], last: Row[]): Taste {
  const m = new Map<string, { id: string; title: string; artist: string; w: number }>();
  const bump = (r: Row, w: number) => {
    if (!r?.id || !r.title) return;
    const o = m.get(r.id);
    if (o) o.w += w; else m.set(r.id, { id: r.id, title: r.title, artist: r.artist || '', w });
  };
  likes.forEach((r, i) => bump(r, 3 + (i < 10 ? 1 : 0)));
  top.forEach((r) => bump(r, 1.5 * Math.min(r.c || 1, 6)));
  last.forEach((r, i) => bump(r, i < 10 ? 2 : 1));
  return [...m.values()].sort((a, b) => b.w - a.w).slice(0, 60);
}

/** Weighted random picks, never two from the same artist, so a taste batch is varied. */
export function pickSeeds(taste: Taste, n: number, avoidIds: Set<string>, avoidArtists: Set<string>, rnd = Math.random): Taste {
  const pool = taste.filter((t) => !avoidIds.has(t.id)).slice(0, 30);
  const picked: Taste = []; const seen = new Set(avoidArtists);
  while (picked.length < n && pool.length) {
    const sum = pool.reduce((a, t) => a + t.w, 0); let r = rnd() * sum, i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].w; if (r <= 0) break; }
    const [t] = pool.splice(i, 1); const k = artistKey(t.title, t.artist);
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    picked.push(t);
  }
  return picked;
}

/** Take one item from each list in turn: [[a1,a2],[b1],[c1,c2]] -> a1,b1,c1,a2,c2 */
export function roundRobin<X>(lists: X[][]): X[] {
  const out: X[] = []; const q = lists.map((l) => [...l]);
  while (q.some((l) => l.length)) for (const l of q) { const x = l.shift(); if (x !== undefined) out.push(x); }
  return out;
}

/** Order candidates so the same artist never plays back to back and no artist appears more than `cap` times. */
export function spread<X>(items: X[], keyOf: (x: X) => string, limit: number, cap = 2, prevKey = ''): X[] {
  const out: X[] = []; const count = new Map<string, number>(); let pending = [...items];
  let last = prevKey;
  while (out.length < limit && pending.length) {
    let i = pending.findIndex((x) => { const k = keyOf(x); return k !== last && (count.get(k) || 0) < cap; });
    if (i < 0) i = pending.findIndex((x) => (count.get(keyOf(x)) || 0) < cap);   // only repeats left
    if (i < 0) break;
    const [x] = pending.splice(i, 1); const k = keyOf(x);
    count.set(k, (count.get(k) || 0) + 1); out.push(x); last = k;
  }
  return out;
}
