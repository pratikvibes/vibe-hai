import { cleanSearchQuery, extractWords, findJioSaavnAudio } from './jiosaavn';

export interface WideAudioMatch {
  url: string;
  mime: string;
  bitrate: number;
  source: 'jiosaavn' | 'audius' | 'hearthis';
}

const REJECT_PATTERNS = /\b(nightcore|karaoke|instrumental|8d|ringtone|lofi|cover|tribute|rehearsal|podcast)\b/i;

function scoreMatch(
  candTitle: string,
  candArtist: string,
  candDurSec: number,
  coreTitle: string,
  cleanArtist: string,
  wantRemix: boolean,
): number {
  if (candDurSec > 0 && (candDurSec < 45 || candDurSec > 900)) return -1;
  if (!wantRemix && REJECT_PATTERNS.test(candTitle)) return -1;

  const titleWords = extractWords(coreTitle);
  if (!titleWords.length) return -1;

  const candTitleWords = extractWords(candTitle);
  const candSet = new Set(candTitleWords);
  const candAll = `${candTitle} ${candArtist}`.toLowerCase();

  const titleMatches = titleWords.filter((w) => candSet.has(w)).length;
  const ratio = titleMatches / titleWords.length;
  if (ratio < 0.78) return -1;

  // Guard against overly noisy/unrelated remix/compilation titles
  if (candTitleWords.length > titleWords.length + 6) return -1;

  let artistMatched = false;
  if (cleanArtist) {
    const aWords = extractWords(cleanArtist);
    artistMatched = aWords.length > 0 && aWords.some((w) => candAll.includes(w));
    // Short/single-word titles like "Faded" require artist overlap to avoid completely different songs
    if (titleWords.length <= 2 && !artistMatched) return -1;
  }

  let score = ratio;
  if (artistMatched) score += 0.45;
  if (!wantRemix && !/\b(remix|bootleg|mashup|flip|slowed|reverb|edit)\b/i.test(candTitle)) score += 0.2;
  return score;
}

export async function findAudiusAudio(title: string, artist: string): Promise<WideAudioMatch | null> {
  if (!title.trim()) return null;
  const { coreTitle, query, cleanArtist } = cleanSearchQuery(title, artist);
  if (!query) return null;
  const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover|edit/i.test(`${title} ${artist}`);

  try {
    const r = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=vibehai`,
      { signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' } },
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    const list: any[] = Array.isArray(j?.data) ? j.data : [];

    let best: any = null;
    let bestScore = -1;
    for (const item of list.slice(0, 10)) {
      if (!item?.id || item?.is_streamable === false) continue;
      const sc = scoreMatch(
        String(item?.title || ''),
        String(item?.user?.name || item?.user?.handle || ''),
        Number(item?.duration || 0),
        coreTitle,
        cleanArtist,
        wantRemix,
      );
      if (sc > bestScore) {
        bestScore = sc;
        best = item;
      }
    }
    if (!best?.id) return null;

    const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(String(best.id))}/stream?app_name=vibehai`;
    const head = await fetch(streamUrl, { method: 'HEAD', signal: AbortSignal.timeout(3500) });
    if (!head.ok) return null;
    const ct = (head.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('audio/') && ct !== 'application/octet-stream') return null;

    return { url: streamUrl, mime: ct || 'audio/mpeg', bitrate: 320000, source: 'audius' };
  } catch {
    return null;
  }
}

export async function findHearThisAudio(title: string, artist: string): Promise<WideAudioMatch | null> {
  if (!title.trim()) return null;
  const { coreTitle, query, cleanArtist } = cleanSearchQuery(title, artist);
  if (!query) return null;
  const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover|edit/i.test(`${title} ${artist}`);

  try {
    const r = await fetch(
      `https://api-v2.hearthis.at/search/?t=${encodeURIComponent(query)}&count=8`,
      { signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' } },
    );
    if (!r.ok) return null;
    const list: any = await r.json();
    if (!Array.isArray(list)) return null;

    let best: any = null;
    let bestScore = -1;
    for (const item of list) {
      if (typeof item?.stream_url !== 'string' || !item.stream_url.startsWith('http')) continue;
      const sc = scoreMatch(
        String(item?.title || ''),
        String(item?.user?.username || item?.user?.permalink || ''),
        Number(item?.duration || 0),
        coreTitle,
        cleanArtist,
        wantRemix,
      );
      if (sc > bestScore) {
        bestScore = sc;
        best = item;
      }
    }
    if (!best?.stream_url) return null;

    const head = await fetch(best.stream_url, { method: 'HEAD', signal: AbortSignal.timeout(3500) });
    if (!head.ok) return null;
    const ct = (head.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('audio/') && ct !== 'application/octet-stream') return null;

    return { url: best.stream_url, mime: ct || 'audio/mpeg', bitrate: 192000, source: 'hearthis' };
  } catch {
    return null;
  }
}

export async function findWideAudioFallback(
  title: string,
  artist: string,
  targetKbps = 192,
): Promise<WideAudioMatch | null> {
  const saavn = await findJioSaavnAudio(title, artist, targetKbps);
  if (saavn) {
    return { url: saavn.url, mime: 'audio/mp4', bitrate: saavn.bitrate, source: 'jiosaavn' };
  }

  const audius = await findAudiusAudio(title, artist);
  if (audius) return audius;

  const hearthis = await findHearThisAudio(title, artist);
  if (hearthis) return hearthis;

  return null;
}
