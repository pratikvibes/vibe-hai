import YouTube from 'youtube-sr';
export type Track = { id: string; title: string; artist: string; thumb: string; duration: number };
export async function searchYT(q: string, limit = 12): Promise<Track[]> {
  const r = await YouTube.search(q, { limit, type: 'video' });
  return r.filter((v) => v.id).map((v) => ({
    id: v.id as string, title: v.title || '', artist: v.channel?.name || '',
    thumb: v.thumbnail?.url || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, duration: Math.round((v.duration || 0) / 1000),
  }));
}
export const clean = (s: string) =>
  s.replace(/[\(\[【][^\)\]】]*[\)\]】]/g, ' ').replace(/official|music video|lyric video|lyrics|audio|video|hd|4k|\| .*$/gi, ' ').replace(/\s+/g, ' ').trim();
export async function getLyrics(title: string, artist: string) {
  const q = encodeURIComponent(`${clean(artist.replace(/- topic|vevo/gi, ''))} ${clean(title)}`);
  const r = await fetch(`https://lrclib.net/api/search?q=${q}`, { headers: { 'User-Agent': 'VibeHai/1.0' } });
  const list: any[] = r.ok ? await r.json() : [];
  const hit = list.find((x) => x.syncedLyrics) || list.find((x) => x.plainLyrics);
  return hit ? { synced: hit.syncedLyrics || null, plain: hit.plainLyrics || null } : { synced: null, plain: null };
}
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
