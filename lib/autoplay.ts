import { searchYT, clean, cleanArtist, candidates, GENERIC_UPLOADER, type Track } from './music';

/* Autoplay / "up next" builder. Ideas ported from the Listen-Together repo:
   several diverse queries run in parallel, junk and re-uploads are dropped, the
   same song is never queued twice, and no single artist floods the list. */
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

type In = { seed: Track; recent?: { title: string; artist: string }[]; exclude?: string[]; limit?: number };

export async function recommend({ seed, recent = [], exclude = [], limit = 12 }: In): Promise<Track[]> {
  const cand = candidates(seed.title, seed.artist);
  const realArtist = cand.find((c) => c.artist && !GENERIC_UPLOADER.test(c.artist))?.artist || '';
  const core = cand[0]?.track || clean(seed.title);

  const qs: { q: string; w: number }[] = [];
  if (realArtist) qs.push({ q: `${realArtist} songs`, w: 3 });
  qs.push({ q: `${core} ${realArtist} similar songs`.replace(/\s+/g, ' ').trim(), w: 2 });
  qs.push({ q: `songs like ${core}`, w: 1.5 });
  const seen = new Set([realArtist.toLowerCase()]);
  for (const r of recent.slice(-6).reverse()) {
    const a = candidates(r.title, r.artist).find((c) => c.artist && !GENERIC_UPLOADER.test(c.artist))?.artist;
    if (a && !seen.has(a.toLowerCase())) { seen.add(a.toLowerCase()); qs.push({ q: `${a} popular songs`, w: 2 }); }
    if (qs.length >= 5) break;
  }

  const settled = await Promise.allSettled(qs.map(async (x) => ({ x, r: await searchYT(x.q, 15) })));
  const ban = new Set(exclude); ban.add(seed.id);
  const keys = [songKey(seed.title, seed.artist), ...recent.map((r) => songKey(r.title, r.artist))];
  const allowDerivative = DERIVATIVE.test(seed.title);

  const pool = new Map<string, { t: Track; s: number }>();
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    s.value.r.forEach((t, i) => {
      if (ban.has(t.id) || t.duration < 60 || t.duration > 600) return;
      if (CLUTTER.test(t.title) || (!allowDerivative && DERIVATIVE.test(t.title))) return;
      const score = s.value.x.w * 10 - i + Math.random() * 4;
      const old = pool.get(t.id);
      if (!old || score > old.s) pool.set(t.id, { t, s: score });
    });
  }

  const ranked = [...pool.values()].sort((a, b) => b.s - a.s);
  const out: Track[] = []; const per = new Map<string, number>(); const taken: string[] = [...keys];
  for (const { t } of ranked) {
    const k = songKey(t.title, t.artist);
    if (taken.some((x) => same(x, k))) continue;
    const ch = fold(t.artist); if ((per.get(ch) || 0) >= 3) continue;
    per.set(ch, (per.get(ch) || 0) + 1); taken.push(k); out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}
