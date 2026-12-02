import { recommend } from '@/lib/autoplay'; import { getUserId, json, unauth } from '@/lib/auth';
export const maxDuration = 30;
export async function POST(req: Request) {
  if (!(await getUserId())) return unauth();
  const { seed, recent = [], exclude = [] } = await req.json();
  if (!seed?.id || !seed?.title) return json({ tracks: [] });
  try {
    const tracks = await recommend({ seed, recent: recent.slice(-12), exclude: exclude.slice(-400) });
    return json({ tracks });
  } catch { return json({ tracks: [] }); }
}
