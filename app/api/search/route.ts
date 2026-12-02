import { searchYT } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  if (!(await getUserId())) return unauth();
  const q = new URL(req.url).searchParams.get('q')?.trim().slice(0, 120);
  if (!q) return json({ tracks: [] });
  try { return json({ tracks: await searchYT(q) }); } catch { return json({ error: 'Search failed, try again' }, 502); }
}
