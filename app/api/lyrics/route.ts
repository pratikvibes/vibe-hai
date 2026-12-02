import { getLyrics } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth';
export async function GET(req: Request) {
  if (!(await getUserId())) return unauth();
  const p = new URL(req.url).searchParams;
  try { return json(await getLyrics(p.get('title') || '', p.get('artist') || '')); } catch { return json({ synced: null, plain: null }); }
}
