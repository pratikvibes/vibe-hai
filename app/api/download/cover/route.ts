import { getUserId, unauth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const uid = await getUserId();
  if (!uid) return unauth();
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^[\w-]{11}$/.test(id)) return new Response('Bad id', { status: 400 });

  for (const variant of ['hqdefault.jpg', 'mqdefault.jpg']) {
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${id}/${variant}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok && r.body) {
        return new Response(r.body, {
          headers: {
            'Content-Type': r.headers.get('content-type') || 'image/jpeg',
            'Cache-Control': 'public, max-age=86400',
          },
        });
      }
    } catch {}
  }
  return new Response('Not found', { status: 404 });
}
