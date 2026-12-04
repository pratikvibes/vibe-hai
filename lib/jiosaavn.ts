// Pure-JS DES-ECB decryption + strict song matching for fallback audio lookup (no OpenSSL legacy provider required).

const IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
const FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
const E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
const P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
const PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
const PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
const SH = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
const S = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
];

const perm = (bits: number[], tbl: number[]) => tbl.map((i) => bits[i - 1]);
const b2b = (buf: Uint8Array) => {
  const o: number[] = [];
  for (const v of buf) for (let i = 7; i >= 0; i--) o.push((v >> i) & 1);
  return o;
};
const b2u = (bits: number[]) => {
  const o = new Uint8Array(bits.length >> 3);
  for (let i = 0; i < o.length; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    o[i] = v;
  }
  return o;
};

function subkeys(key: string) {
  const k = perm(b2b(Buffer.from(key, 'utf8')), PC1);
  let c = k.slice(0, 28);
  let d = k.slice(28);
  const out: number[][] = [];
  for (let r = 0; r < 16; r++) {
    c = c.slice(SH[r]).concat(c.slice(0, SH[r]));
    d = d.slice(SH[r]).concat(d.slice(0, SH[r]));
    out.push(perm(c.concat(d), PC2));
  }
  return out;
}

function feistel(r: number[], sk: number[]) {
  const er = perm(r, E);
  const x = er.map((b, i) => b ^ sk[i]);
  const o: number[] = [];
  for (let i = 0; i < 8; i++) {
    const c = x.slice(i * 6, i * 6 + 6);
    const row = (c[0] << 1) | c[5];
    const col = (c[1] << 3) | (c[2] << 2) | (c[3] << 1) | c[4];
    const v = S[i][row * 16 + col];
    for (let b = 3; b >= 0; b--) o.push((v >> b) & 1);
  }
  return perm(o, P);
}

export function decryptDesEcb(b64: string, keyStr = '38346591'): string {
  const raw = Buffer.from(b64, 'base64');
  const sks = subkeys(keyStr).reverse();
  const out = new Uint8Array(raw.length);
  for (let i = 0; i + 8 <= raw.length; i += 8) {
    const b = perm(b2b(raw.subarray(i, i + 8)), IP);
    let l = b.slice(0, 32);
    let r = b.slice(32);
    for (let round = 0; round < 16; round++) {
      const f = feistel(r, sks[round]);
      const nr = l.map((v, j) => v ^ f[j]);
      l = r;
      r = nr;
    }
    out.set(b2u(perm(r.concat(l), FP)), i);
  }
  const pad = out[out.length - 1];
  const trimmed = pad >= 1 && pad <= 8 ? out.subarray(0, out.length - pad) : out;
  return Buffer.from(trimmed).toString('utf8');
}

const NOISE_WORDS = /\b(official|music|video|audio|lyrical|lyrics|full\s*song|song|4k|hd|uhd|mv|hd\s*video|remix|lofi|slowed|reverb)\b/gi;
const LABEL_NAMES = /^(yrf|t-series|sony music india|zee music company|tips official|saregama|speed records|eros now|vevo|shemaroo)$/i;

export function cleanSearchQuery(title: string, artist: string): { coreTitle: string; query: string; cleanArtist: string } {
  const stripped = title
    .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ')
    .replace(/[|•·–—]+/g, ' | ');
  const parts = stripped
    .split('|')
    .map((p) => p.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const coreTitle = parts[0] || title.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const extra = parts[1] && parts[1].length <= 36 ? parts[1] : '';
  const cleanArtist = artist && !LABEL_NAMES.test(artist.trim()) ? artist.replace(/\s*-\s*Topic$/i, '').trim() : '';
  const query = [coreTitle, extra || cleanArtist].filter(Boolean).join(' ').trim();
  return { coreTitle, query: query || title, cleanArtist };
}

export function extractWords(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

async function queryJioSaavn(
  searchTerm: string,
  title: string,
  coreTitle: string,
  cleanArtist: string,
  wantRemix: boolean,
): Promise<string | null> {
  const searchUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&ctx=web6dot0&n=8&q=${encodeURIComponent(searchTerm)}`;
  const sr = await fetch(searchUrl, {
    signal: AbortSignal.timeout(4500),
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!sr.ok) return null;
  const sj: any = await sr.json();
  const list: any[] = Array.isArray(sj?.results) ? sj.results : [];
  if (!list.length) return null;

  const titleWords = extractWords(coreTitle);
  const titleLower = title.toLowerCase();

  let best: any = null;
  let bestScore = -1;
  for (const item of list) {
    const dur = Number(item?.more_info?.duration || item?.duration || 0);
    if (dur > 0 && dur < 45) continue;

    const candTitle = String(item?.song || '');
    const candAll = `${candTitle} ${item?.album || ''} ${item?.primary_artists || ''} ${item?.singers || ''}`.toLowerCase();
    if (!wantRemix && /\b(nightcore|karaoke|instrumental|8d|ringtone|lofi|cover)\b/i.test(candTitle)) continue;

    const candTitleWords = new Set(extractWords(candTitle));
    const matched = titleWords.filter((w) => candTitleWords.has(w) || candAll.includes(w)).length;
    const ratio = titleWords.length ? matched / titleWords.length : 0;
    if (ratio < 0.65) continue;

    let bonus = 0;
    if (cleanArtist && extractWords(cleanArtist).some((w) => candAll.includes(w))) bonus += 0.35;
    if (item?.album && titleLower.includes(String(item.album).toLowerCase())) bonus += 0.25;

    const score = ratio + bonus;
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best?.id ? String(best.id) : null;
}

export async function findJioSaavnAudio(
  title: string,
  artist: string,
  targetKbps = 192,
): Promise<{ url: string; bitrate: number } | null> {
  if (!title.trim()) return null;
  const { coreTitle, query, cleanArtist } = cleanSearchQuery(title, artist);
  if (!query) return null;

  const wantRemix = /remix|lofi|slowed|unplugged|reprise|nightcore|instrumental|cover/i.test(`${title} ${artist}`);

  try {
    let songId = await queryJioSaavn(query, title, coreTitle, cleanArtist, wantRemix);
    if (!songId && coreTitle && coreTitle.toLowerCase() !== query.toLowerCase()) {
      songId = await queryJioSaavn(coreTitle, title, coreTitle, cleanArtist, wantRemix);
    }
    if (!songId) return null;

    const dr = await fetch(
      `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&ctx=web6dot0&pids=${encodeURIComponent(songId)}`,
      { signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' } },
    );
    if (!dr.ok) return null;
    const dj: any = await dr.json();
    const song = dj?.songs?.[0];
    if (!song?.encrypted_media_url) return null;

    const baseUrl = decryptDesEcb(song.encrypted_media_url);
    if (!baseUrl.startsWith('http')) return null;

    const suffix = targetKbps >= 256 ? '_320.' : targetKbps >= 160 ? '_160.' : '_96.';
    const candidates = [baseUrl.replace(/_\d+\./, suffix), baseUrl.replace(/_\d+\./, '_320.'), baseUrl];
    for (const u of candidates) {
      try {
        const hr = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
        if (hr.ok) return { url: u, bitrate: targetKbps * 1000 };
      } catch {}
    }
    return { url: baseUrl, bitrate: 96000 };
  } catch {
    return null;
  }
}

export async function findJioSaavnStrictAudio(
  title: string,
  artist: string,
  expectedDurSec: number,
  targetKbps = 192,
): Promise<{ url: string; matchedTitle: string } | null> {
  if (!title.trim() || !expectedDurSec || expectedDurSec <= 0) return null;
  const { coreTitle, query, cleanArtist } = cleanSearchQuery(title, artist);
  if (!query) return null;
  const origLower = `${title} ${artist}`.toLowerCase();

  try {
    const queryStrict = async (term: string): Promise<{ id: string; title: string } | null> => {
      const sr = await fetch(
        `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&ctx=web6dot0&n=8&q=${encodeURIComponent(term)}`,
        { signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' } },
      );
      if (!sr.ok) return null;
      const sj: any = await sr.json();
      const list: any[] = Array.isArray(sj?.results) ? sj.results : [];
      const titleWords = extractWords(coreTitle);
      if (!titleWords.length) return null;

      let best: any = null;
      let bestScore = -1;
      for (const item of list) {
        const dur = Number(item?.more_info?.duration || item?.duration || 0);
        if (!dur || Math.abs(dur - expectedDurSec) > 6) continue;
        const candTitle = String(item?.song || '');
        const candArtist = `${item?.primary_artists || ''} ${item?.singers || ''}`;
        const candLower = `${candTitle} ${candArtist}`.toLowerCase();
        let variantBlocked = false;
        for (const tag of ['nightcore', 'karaoke', 'cover', '8d', 'slowed', 'instrumental', 'ringtone', 'lofi', 'reverb', 'mashup', 'remix', 'bootleg', 'tribute']) {
          const tagRe = new RegExp(`\\b${tag}\\b`, 'i');
          if (tagRe.test(candTitle) && !tagRe.test(origLower)) {
            variantBlocked = true;
            break;
          }
        }
        if (variantBlocked) continue;

        const candTitleWords = extractWords(candTitle);
        const candSet = new Set(candTitleWords);
        const matched = titleWords.filter((w) => candSet.has(w)).length;
        const ratio = matched / titleWords.length;
        if (ratio < 0.85 || candTitleWords.length > titleWords.length + 6) continue;

        let artistMatched = false;
        if (cleanArtist) {
          const aWords = extractWords(cleanArtist);
          if (aWords.length > 0) {
            artistMatched = aWords.some((w) => candLower.includes(w));
            if (!artistMatched) continue;
          }
        }
        const sc = ratio + (artistMatched ? 0.5 : 0) - Math.abs(dur - expectedDurSec) * 0.03;
        if (sc > bestScore) {
          bestScore = sc;
          best = item;
        }
      }
      return best?.id ? { id: String(best.id), title: String(best.song || '') } : null;
    };

    let hit = await queryStrict(query);
    if (!hit && coreTitle && coreTitle.toLowerCase() !== query.toLowerCase()) {
      hit = await queryStrict(coreTitle);
    }
    if (!hit) return null;

    const dr = await fetch(
      `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&ctx=web6dot0&pids=${encodeURIComponent(hit.id)}`,
      { signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'Mozilla/5.0' } },
    );
    if (!dr.ok) return null;
    const song = (await dr.json())?.songs?.[0];
    if (!song?.encrypted_media_url) return null;
    const baseUrl = decryptDesEcb(song.encrypted_media_url);
    if (!baseUrl.startsWith('http')) return null;

    const suffix = targetKbps >= 256 ? '_320.' : targetKbps >= 160 ? '_160.' : '_96.';
    for (const u of [baseUrl.replace(/_\d+\./, suffix), baseUrl.replace(/_\d+\./, '_320.'), baseUrl]) {
      try {
        const hr = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
        if (hr.ok) return { url: u, matchedTitle: hit.title };
      } catch {}
    }
    return { url: baseUrl, matchedTitle: hit.title };
  } catch {
    return null;
  }
}
