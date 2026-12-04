import { sql } from '@/lib/db'; import { json } from '@/lib/auth';
export const dynamic = 'force-dynamic';
/* public share link data: no login needed, but only for playlists that are switched to Public */
export async function GET(_: Request, { params }: any) {
  const p = (await sql`SELECT p.id,p.name,p.cover,p.slug,u.username,u.display_name,u.avatar FROM playlists p JOIN users u ON u.id=p.user_id WHERE p.slug=${String(params.slug).slice(0, 20)} AND p.is_public`)[0];
  if (!p) return json({ error: 'Not found' }, 404);
  let tracks: any[];
  try { tracks = await sql`SELECT video_id AS id,title,artist,thumb,duration FROM playlist_tracks WHERE playlist_id=${p.id} ORDER BY pos NULLS LAST, id`; }
  catch { tracks = await sql`SELECT video_id AS id,title,artist,thumb,duration FROM playlist_tracks WHERE playlist_id=${p.id} ORDER BY id`; }
  return json({ id: p.id, name: p.name, cover: p.cover, slug: p.slug, owner: { username: p.username, display_name: p.display_name, avatar: p.avatar }, tracks });
}
