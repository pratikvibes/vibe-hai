export const maxDuration = 30;
import { spotifyPlaylist } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth';
export async function POST(req: Request) {
  if (!(await getUserId())) return unauth();
  try { return json(await spotifyPlaylist((await req.json()).url || '')); } catch (e: any) { return json({ error: e.message }, 400); }
}
