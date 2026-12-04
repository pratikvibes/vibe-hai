import type { Track } from './music';
import { artistKey, type Taste } from './taste';

/* Ranking for the automatic queue. Pure functions only (no database, no network), so it is easy to test.

   Flow:  candidates (YouTube + your own song graph)  ->  scoreAll()  ->  arrange()
     scoreAll  gives every candidate one number from: how close it is to the session, how well it fits your
               taste, how you treat its artist, how fresh it is, how other people treat it, minus skip penalties
     arrange   picks the final order with MMR (relevance minus similarity to what is already picked), so the
               same artist never plays back to back, and about 1 song in 5 is a "new artist" exploration pick.

   Weights follow the public ideas of the big services: implicit signals (finish, like, skip), session context,
   popularity damping, and a little exploration. */

export type Cand = Track & {
  near: number;    // 0..1  how close it was in the YouTube Mix / artist lists of the song playing now
  taste: number;   // 0..1  how highly the Mixes of songs from YOUR taste ranked it
  g: number;       // >=0   strength in your own song graph (shared playlists, likes, listening sessions)
  intent: number;  // 0..1  how well it fits what you searched for (already faded with the session)
  n: number;       // how many different sources suggested it
};

export type Signals = {
  affinity: Map<string, number>;                  // artist key -> -1..1 (finish/like/search up, skips down)
  songPen: Map<string, number>;                   // video id -> 0..1 skip penalty
  heard: Set<string>;                             // played in the last 7 days
  crowd?: Map<string, { f: number; s: number }>;  // all users: finishes / skips of an autoplayed song
};

export type Ctx = {
  taste: Taste; sig: Signals; prevKey: string; explore: number; limit: number;
  key: (t: Track) => string; same: (a: string, b: string) => boolean; rnd?: () => number;
};

export type EventRow = { video_id: string; title?: string | null; artist?: string | null; kind: string; auto?: boolean | null; age: number };

/* ---------------- listening events -> signals ---------------- */
const HALF_LIFE_DAYS = 30;
const decay = (age: number) => Math.pow(0.5, Math.max(0, age) / HALF_LIFE_DAYS);

/** Turn raw events into per-artist affinity and per-song skip penalties. Old events fade (30 day half-life). */
export function foldEvents(rows: EventRow[]): Pick<Signals, 'affinity' | 'songPen'> {
  const a = new Map<string, number>(), p = new Map<string, number>();
  for (const r of rows) {
    const d = decay(r.age), auto = r.auto !== false;
    // weights: like +2, search-then-play +1.5, finish +1 (autoplayed songs only +0.4), part +0.2,
    // skip within 30 s -1.5 when the queue picked it (-0.5 when you picked it yourself)
    const w = r.kind === 'like' ? 2 : r.kind === 'search' ? 1.5 : r.kind === 'finish' ? (auto ? 0.4 : 1) : r.kind === 'part' ? 0.2 : r.kind === 'skip' ? (auto ? -1.5 : -0.5) : 0;
    if (!w) continue;
    const k = artistKey(r.title || '', r.artist || '');
    if (k) a.set(k, (a.get(k) || 0) + w * d);
    if (r.kind === 'skip' && auto) p.set(r.video_id, Math.min(1, (p.get(r.video_id) || 0) + 0.7 * d));
  }
  const affinity = new Map<string, number>();
  a.forEach((v, k) => affinity.set(k, Math.tanh(v / 4)));
  return { affinity, songPen: p };
}

/* ---------------- cheap content tags (language / style), read from the title ---------------- */
const WORDS: [string, RegExp][] = [
  ['hindi', /\b(hindi|bollywood)\b/i], ['punjabi', /\b(punjabi|bhangra)\b/i], ['tamil', /\btamil\b/i], ['telugu', /\btelugu\b/i],
  ['malayalam', /\bmalayalam\b/i], ['kannada', /\bkannada\b/i], ['bengali', /\b(bengali|bangla)\b/i], ['marathi', /\bmarathi\b/i],
  ['bhojpuri', /\bbhojpuri\b/i], ['urdu', /\burdu\b/i], ['korean', /\b(korean|k-?pop)\b/i], ['spanish', /\b(spanish|reggaeton|latino)\b/i],
  ['lofi', /\blo-?fi\b/i], ['remix', /\bremix\b/i], ['acoustic', /\b(acoustic|unplugged)\b/i], ['cover', /\bcover\b/i], ['reprise', /\breprise\b/i],
];
const SCRIPTS: [string, RegExp][] = [
  ['s-deva', /\p{Script=Devanagari}/u], ['s-guru', /\p{Script=Gurmukhi}/u], ['s-taml', /\p{Script=Tamil}/u], ['s-telu', /\p{Script=Telugu}/u],
  ['s-arab', /\p{Script=Arabic}/u], ['s-hang', /\p{Script=Hangul}/u], ['s-kana', /\p{Script=Hiragana}|\p{Script=Katakana}/u],
];
export function tagsOf(...parts: string[]): Set<string> {
  const s = parts.join(' '); const out = new Set<string>();
  for (const [t, re] of WORDS) if (re.test(s)) out.add(t);
  for (const [t, re] of SCRIPTS) if (re.test(s)) out.add(t);
  return out;
}

/** What your taste list says about artists and tags (as shares of the total weight). */
function profile(taste: Taste) {
  const art = new Map<string, number>(), tag = new Map<string, number>(); let maxA = 0, total = 0;
  for (const t of taste) {
    total += t.w;
    const k = artistKey(t.title, t.artist); if (k) { const v = (art.get(k) || 0) + t.w; art.set(k, v); if (v > maxA) maxA = v; }
    tagsOf(t.title, t.artist).forEach((g) => tag.set(g, (tag.get(g) || 0) + t.w));
  }
  return { art, tag, maxA, total };
}

/* ---------------- scoring ---------------- */
export type Scored = { c: Cand; score: number; ak: string; tags: Set<string> };

export function scoreAll(cands: Cand[], ctx: Ctx): Scored[] {
  const P = profile(ctx.taste), hasTaste = ctx.taste.length > 0, sig = ctx.sig;
  const maxG = cands.reduce((m, c) => Math.max(m, c.g), 0);
  const wS = hasTaste ? 0.35 : 0.6, wT = hasTaste ? 0.25 : 0;   // without a taste profile the session carries more weight
  return cands.map((c) => {
    const ak = artistKey(c.title, c.artist), tags = tagsOf(c.title, c.artist);
    // session: noisy-OR of the evidence, so two weak signals beat one weak signal, and one strong signal is enough
    const gS = maxG > 0 ? Math.sqrt(c.g / maxG) : 0;
    const session = 1 - (1 - c.near * 0.8) * (1 - gS) * (1 - c.intent);
    // taste fit: your favourite artists, your language/style tags, and how Mixes of your songs ranked it
    let tagFit = 0.5;
    if (tags.size && P.total > 0) tagFit = Math.min(1, 2 * Math.max(...[...tags].map((g) => (P.tag.get(g) || 0) / P.total)));
    const artFit = P.maxA ? Math.min(1, (P.art.get(ak) || 0) / P.maxA) : 0;
    const tasteFit = 0.4 * artFit + 0.2 * tagFit + 0.4 * c.taste;
    const aff = sig.affinity.get(ak) || 0;
    const fresh = sig.heard.has(c.id) ? 0 : 1;
    const cr = sig.crowd?.get(c.id); const crowd = cr ? (cr.f + 1) / (cr.f + cr.s + 2) : 0.5;
    const agree = Math.min(0.05, 0.025 * (c.n - 1));
    const pen = 0.6 * (sig.songPen.get(c.id) || 0) + (aff < -0.5 ? 0.2 : 0);
    const score = wS * session + wT * tasteFit + 0.15 * ((aff + 1) / 2) + 0.1 * fresh + 0.1 * crowd + agree - pen;
    return { c, score, ak, tags };
  });
}

/* ---------------- final order: MMR + exploration ---------------- */
const LAMBDA = 0.7, CAP = 2, EXPLORE_EVERY = 5;
const jaccard = (a: Set<string>, b: Set<string>) => { if (!a.size || !b.size) return 0; let i = 0; a.forEach((x) => { if (b.has(x)) i++; }); return i / (a.size + b.size - i); };

export function arrange(scored: Scored[], ctx: Ctx): Track[] {
  const rnd = ctx.rnd || Math.random;
  const pool = [...scored].sort((x, y) => y.score - x.score);
  const known = new Set<string>([...ctx.sig.affinity.entries()].filter(([, v]) => v > 0.05).map(([k]) => k));
  ctx.taste.forEach((t) => { const k = artistKey(t.title, t.artist); if (k) known.add(k); });
  const out: Scored[] = [], count = new Map<string, number>(), keys: string[] = []; let last = ctx.prevKey;

  const sim = (s: Scored) => out.reduce((m, o) => Math.max(m, o.ak && o.ak === s.ak ? 1 : 0.5 * jaccard(o.tags, s.tags)), 0);
  const dupe = (s: Scored) => { const k = ctx.key(s.c); return keys.some((x) => ctx.same(x, k)); };
  const okArtist = (s: Scored, relaxLast: boolean, relaxCap: boolean) => (relaxLast || !s.ak || s.ak !== last) && (relaxCap || (count.get(s.ak || s.c.id) || 0) < CAP);

  while (out.length < ctx.limit && pool.length) {
    const wantExplore = ctx.explore > 0 && out.length % EXPLORE_EVERY === EXPLORE_EVERY - 1;
    let pick: Scored | undefined;
    if (wantExplore) { // a plausible song by an artist you have not shown a liking for yet; random among the best few
      const top = pool.filter((s) => s.ak && !known.has(s.ak) && !dupe(s) && okArtist(s, false, false)).slice(0, 3);
      if (top.length) pick = top[Math.floor(rnd() * top.length)];
    }
    if (!pick) {
      for (const [rl, rc] of [[false, false], [true, false], [true, true]] as const) {
        let best = -Infinity;
        for (const s of pool) {
          if (dupe(s) || !okArtist(s, rl, rc)) continue;
          const m = LAMBDA * s.score - (1 - LAMBDA) * sim(s);
          if (m > best) { best = m; pick = s; }
        }
        if (pick) break;
      }
    }
    if (!pick) break;
    pool.splice(pool.indexOf(pick), 1);
    out.push(pick); keys.push(ctx.key(pick.c)); last = pick.ak; count.set(pick.ak || pick.c.id, (count.get(pick.ak || pick.c.id) || 0) + 1);
  }
  return out.map(({ c }) => ({ id: c.id, title: c.title, artist: c.artist, thumb: c.thumb, duration: c.duration }));
}
