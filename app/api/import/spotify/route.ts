export const maxDuration = 30;
import { spotifyPlaylist, fetchSpotifyCover } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth';
export async function POST(req: Request) {
  if (!(await getUserId())) return unauth();
  try {
    const { coverUrl, ...pl } = await spotifyPlaylist((await req.json()).url || '');
    return json({ ...pl, cover: await fetchSpotifyCover(coverUrl) }); // cover = data URL, or null when Spotify has none / it could not be read
  } catch (e: any) { return json({ error: e.message }, 400); }
}
