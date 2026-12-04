import { searchYT, mixYT, clean, cleanArtist, type Track } from './music';
import { artistsOf, artistKey, pickSeeds, type Taste } from './taste';
import { scoreAll, arrange, type Cand, type Signals } from './rank';
import type { GraphCand } from './graph';

/* Autoplay / "up next" builder (v2: scored, not just interleaved).
   1. Candidates come from several sources, run in parallel:
        near    - what fits the song playing now (YouTube Mix of it + its artist)
        taste   - what fits YOU (Mixes of songs from your likes / most played / latest plays, and those artists' songs)
        intent  - what you SEARCHED for, when this session started from a search (fades over ~10 songs)
        graph   - your own song graph from the database: shared playlists, likes, and songs that were played after each other
   2. Junk (slowed, nightcore, karaoke, 1-hour uploads), re-uploads of the same song and already-played songs are dropped.
   3. lib/rank.ts scores every candidate (session fit, taste, artist affinity, freshness, crowd finish rate, skip penalties)
      and arranges the final list with MMR + about 1 in 5 exploration picks. */
const DERIVATIVE = /\b(slowed|reverb|sped\s*up|speed\s*up|nightcore|8d|bass\s*boosted|karaoke|instrumental|mash-?up|medley|parody|type\s+beat|ringtone|chipmunk|pitched)\b/i;
const CLUTTER = /\b(1\s*hour|2\s*hours|10\s*hours|full\s*album|podcast|interview|tutorial|reaction|unboxing|review|behind\s*the\s*scenes|making\s*of|compilation|jukebox|playlist|mix|shorts?|status|trailer|teaser|promo|live\s*stream|24\/7|radio)\b/i;

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Same song under a different upload -> same key. */
export function songKey(title: string, artist: string) {
  const a = fold(cleanArtist(artist));
  let t = fold(clean((title || '').split(/\s*(?:\||•|·)\s*/)[0]));
  if (a.length >= 3) t = t.replace(new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), ' ');
  const parts = t.split(/\s+-\s+|\s+/).filter(Boolean);
  return parts.slice(0, 6).join('');
}
const same = (a: string, b: string) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 6 && (a.includes(b) || b.includes(a))));

export type Intent = { id: string; title: string; artist: string; query: string; left: number };
type In = {
  seed: Track; recent?: { title: string; artist: string }[]; exclude?: string[]; taste?: Taste; limit?: number;
  graph?: GraphCand[]; signals?: Signals; intent?: Intent | null;
  crowd?: (ids: string[]) => Promise<Map<string, { f: number; s: number }>>;
  rnd?: () => number;
};

const DUR_MIN = 90, DUR_MAX = 540;
const rankScore = (i: number, k: number) => 1 / (1 + i / k);

export async function recommend({ seed, recent = [], exclude = [], taste = [], limit = 12, graph = [], signals, intent = null, crowd, rnd }: In): Promise<Track[]> {
  const seedArtists = artistsOf(seed.title, seed.artist);
  const core = clean((seed.title || '').split(/\s*(?:\||•|·)\s*/)[0]).split(/\s+-\s+/)[0] || clean(seed.title);
  const ban = new Set(exclude); ban.add(seed.id);
  const allowDerivative = DERIVATIVE.test(seed.title);
  const left = intent ? Math.max(0, Math.min(1, intent.left)) : 0;
  const useIntent = !!intent && left >= 0.2;

  // taste seeds: different artists each time, and not the artist that is already playing
  const hasTaste = taste.length > 0;
  const avoidArtists = new Set([artistKey(seed.title, seed.artist), ...recent.slice(-3).map((r) => artistKey(r.title, r.artist))].filter(Boolean));
  const tSeeds = hasTaste ? pickSeeds(taste, 3, new Set([seed.id]), avoidArtists) : [];
  const tArtists = hasTaste ? [...new Set(pickSeeds(taste, 4, new Set(), avoidArtists).map((t) => artistsOf(t.title, t.artist)[0]).filter(Boolean))].slice(0, 2) : [];

  type Job = { bucket: 'near' | 'taste' | 'intent'; run: () => Promise<Track[]> };
  const jobs: Job[] = [
    { bucket: 'near', run: () => mixYT(seed.id, 25) },
    { bucket: 'near', run: () => searchYT(seedArtists[0] ? `${seedArtists[0]} songs` : `songs like ${core}`, 15) },
    ...tSeeds.map((t): Job => ({ bucket: 'taste', run: () => mixYT(t.id, 25) })),
    ...tArtists.map((a): Job => ({ bucket: 'taste', run: () => searchYT(`${a} popular songs`, 15) })),
    ...(useIntent && intent!.query ? [{ bucket: 'intent', run: () => searchYT(intent!.query, 15) } as Job] : []),
    ...(useIntent && intent!.id !== seed.id ? [{ bucket: 'intent', run: () => mixYT(intent!.id, 20) } as Job] : []),
  ];
  const settled = await Promise.allSettled(jobs.map((j) => j.run()));

  // drop anything already queued, played, junk or a repeat of the same song
  const taken: string[] = [songKey(seed.title, seed.artist), ...recent.map((r) => songKey(r.title, r.artist))];
  const usable = (t: Track) => {
    if (!t.id || ban.has(t.id) || t.duration < DUR_MIN || t.duration > DUR_MAX) return false;
    if (CLUTTER.test(t.title) || (!allowDerivative && DERIVATIVE.test(t.title))) return false;
    const k = songKey(t.title, t.artist); if (taken.some((x) => same(x, k))) return false;
    return true;
  };

  // one pool: every source adds its evidence to the same candidate
  const pool = new Map<string, Cand & { srcs: Set<string> }>();
  const touch = (t: Track, src: string) => {
    let c = pool.get(t.id);
    if (!c) { c = { ...t, near: 0, taste: 0, g: 0, intent: 0, n: 0, srcs: new Set() }; pool.set(t.id, c); }
    if (!c.srcs.has(src)) { c.srcs.add(src); c.n++; }
    return c;
  };
  settled.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const b = jobs[i].bucket;
    r.value.filter(usable).forEach((t, k) => {
      const c = touch(t, b + i), v = rankScore(k, 6);
      if (b === 'near') c.near = Math.max(c.near, v);
      else if (b === 'taste') c.taste = Math.max(c.taste, v);
      else c.intent = Math.max(c.intent, v * left);
    });
  });
  graph.filter(usable).forEach((t) => { const c = touch(t, 'graph'); c.g = Math.max(c.g, t.g); });

  // songs by the artist you searched for fit the search best
  if (useIntent) {
    const ik = artistKey(intent!.title, intent!.artist);
    if (ik) pool.forEach((c) => { if (artistKey(c.title, c.artist) === ik) c.intent = Math.max(c.intent, 0.7 * left); });
  }

  const cands = [...pool.values()];
  const sig: Signals = signals || { affinity: new Map(), songPen: new Map(), heard: new Set() };
  if (crowd && cands.length) { try { sig.crowd = await crowd(cands.map((c) => c.id)); } catch {} }

  const scored = scoreAll(cands, { taste, sig, prevKey: '', explore: 0.2, limit, key: (t) => songKey(t.title, t.artist), same, rnd });
  return arrange(scored, { taste, sig, prevKey: artistKey(seed.title, seed.artist), explore: 0.2, limit, key: (t) => songKey(t.title, t.artist), same, rnd });
}
