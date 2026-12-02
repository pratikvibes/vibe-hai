import { searchYT, mixYT, clean, cleanArtist, type Track } from './music';
import { artistsOf, artistKey, pickSeeds, roundRobin, spread, type Taste } from './taste';

/* Autoplay / "up next" builder.
   The queue is built from TWO kinds of sources, run in parallel:
     near  - what fits the song that is playing now (YouTube Mix of it + its artist)
     taste - what fits YOU: YouTube Mixes of songs picked from your likes, most played and latest plays,
             plus those artists' popular songs
   Taste is the bigger share, so playing one random search result never drags the whole queue into that
   one sound. Then junk and re-uploads are dropped, the same song is never queued twice, and the same
   artist never plays back to back. (Filtering ideas from the Listen-Together repo.) */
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

type In = { seed: Track; recent?: { title: string; artist: string }[]; exclude?: string[]; taste?: Taste; limit?: number };

const DUR_MIN = 90, DUR_MAX = 540;

export async function recommend({ seed, recent = [], exclude = [], taste = [], limit = 12 }: In): Promise<Track[]> {
  const seedArtists = artistsOf(seed.title, seed.artist);
  const core = clean((seed.title || '').split(/\s*(?:\||•|·)\s*/)[0]).split(/\s+-\s+/)[0] || clean(seed.title);
  const ban = new Set(exclude); ban.add(seed.id);
  const allowDerivative = DERIVATIVE.test(seed.title);

  // taste seeds: different artists each time, and not the artist that is already playing
  const hasTaste = taste.length > 0;
  const avoidArtists = new Set([artistKey(seed.title, seed.artist), ...recent.slice(-3).map((r) => artistKey(r.title, r.artist))].filter(Boolean));
  const tSeeds = hasTaste ? pickSeeds(taste, 3, new Set([seed.id]), avoidArtists) : [];
  const tArtists = hasTaste ? [...new Set(pickSeeds(taste, 4, new Set(), avoidArtists).map((t) => artistsOf(t.title, t.artist)[0]).filter(Boolean))].slice(0, 2) : [];

  type Job = { bucket: 'near' | 'taste'; run: () => Promise<Track[]> };
  const jobs: Job[] = [
    { bucket: 'near', run: () => mixYT(seed.id, 25) },
    { bucket: 'near', run: () => searchYT(seedArtists[0] ? `${seedArtists[0]} songs` : `songs like ${core}`, 15) },
    ...tSeeds.map((t): Job => ({ bucket: 'taste', run: () => mixYT(t.id, 25) })),
    ...tArtists.map((a): Job => ({ bucket: 'taste', run: () => searchYT(`${a} popular songs`, 15) })),
  ];
  const settled = await Promise.allSettled(jobs.map((j) => j.run()));

  // clean each source, drop anything already queued, played, junk or a repeat of the same song
  const taken: string[] = [songKey(seed.title, seed.artist), ...recent.map((r) => songKey(r.title, r.artist))];
  const usable = (t: Track) => {
    if (!t.id || ban.has(t.id) || t.duration < DUR_MIN || t.duration > DUR_MAX) return false;
    if (CLUTTER.test(t.title) || (!allowDerivative && DERIVATIVE.test(t.title))) return false;
    const k = songKey(t.title, t.artist); if (taken.some((x) => same(x, k))) return false;
    return true;
  };
  const near: Track[][] = [], tst: Track[][] = [];
  settled.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const list = r.value.filter(usable);
    (jobs[i].bucket === 'near' ? near : tst).push(list);
  });

  // every source gives its songs in turn, so one seed never dominates
  const nearList = roundRobin(near), tasteList = roundRobin(tst);
  // pattern: taste x3, then 1 near, repeat (3 of every 4 songs follow your taste, 1 stays close to the song playing)
  const merged: Track[] = []; const seenIds = new Set<string>(), seenKeys: string[] = [];
  const take = (src: Track[]) => {
    while (src.length) {
      const t = src.shift()!, k = songKey(t.title, t.artist);
      if (seenIds.has(t.id) || seenKeys.some((x) => same(x, k))) continue;
      seenIds.add(t.id); seenKeys.push(k); merged.push(t); return true;
    }
    return false;
  };
  const pattern = hasTaste ? ['t', 't', 't', 'n'] : ['n'];
  for (let i = 0; merged.length < limit * 3; i++) {
    const want = pattern[i % pattern.length];
    const ok = want === 't' ? take(tasteList) || take(nearList) : take(nearList) || take(tasteList);
    if (!ok) break;
  }

  const prevKey = artistKey(seed.title, seed.artist);
  return spread(merged, (t) => artistKey(t.title, t.artist) || t.id, limit, 2, prevKey);
}
