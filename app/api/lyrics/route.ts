import { getLyrics } from '@/lib/music'; import { getUserId, json, unauth } from '@/lib/auth';
export async function GET(req: Request) {
  if (!(await getUserId())) return unauth();
  const p = new URL(req.url).searchParams;
  try { return json(await getLyrics(p.get('title') || '', p.get('artist') || '', +(p.get('duration') || 0))); } catch { return json({ lines: null, plain: null }); }
}
