import { sql } from '@/lib/db'; import { getUserId, json, unauth } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const uid = await getUserId(); if (!uid) return unauth();
  const range = new URL(req.url).searchParams.get('range') || 'all';
  const days = range === 'year' ? 365 : range === 'month' ? 30 : 36500;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const [tot, tracks, artists, hours, dayRows] = await Promise.all([
    sql`SELECT COALESCE(SUM(seconds),0)::int s, COUNT(*)::int plays FROM history WHERE user_id=${uid} AND played_at>=${since}`,
    sql`SELECT video_id id, MAX(title) title, MAX(artist) artist, COUNT(*)::int plays FROM history WHERE user_id=${uid} AND played_at>=${since} GROUP BY video_id ORDER BY plays DESC LIMIT 5`,
    sql`SELECT artist, COUNT(*)::int plays FROM history WHERE user_id=${uid} AND played_at>=${since} GROUP BY artist ORDER BY plays DESC LIMIT 5`,
    sql`SELECT EXTRACT(HOUR FROM played_at)::int h, COUNT(*)::int c FROM history WHERE user_id=${uid} AND played_at>=${since} GROUP BY h ORDER BY c DESC LIMIT 1`,
    sql`SELECT DISTINCT played_at::date d FROM history WHERE user_id=${uid} ORDER BY d DESC`,
  ]);
  let streak = 0, prev: number | null = null;
  for (const r of dayRows) {
    const t = new Date(r.d).setHours(0, 0, 0, 0);
    if (prev === null) { if (Date.now() - t > 2 * 864e5) break; streak = 1; }
    else if (prev - t === 864e5) streak++; else break;
    prev = t;
  }
  return json({ minutes: Math.round(tot[0].s / 60), plays: tot[0].plays, tracks, artists, peakHour: hours[0]?.h ?? null, streak });
}
