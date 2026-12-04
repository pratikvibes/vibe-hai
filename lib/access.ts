import { sql } from '@/lib/db';
export type Role = 'owner' | 'collab' | 'viewer';

/** What this person may do with a playlist: owner (everything), collab (add / remove songs), viewer (public only), or null (no access). */
export async function access(uid: number | null, rawId: string | number) {
  const id = Number(rawId); if (!Number.isInteger(id)) return null;
  const r = await sql`SELECT p.id,p.user_id,p.name,p.cover,p.is_public,p.slug,u.username,u.display_name,u.avatar,
    EXISTS(SELECT 1 FROM playlist_collabs c WHERE c.playlist_id=p.id AND c.user_id=${uid}) AS is_collab,
    EXISTS(SELECT 1 FROM playlist_saves s WHERE s.playlist_id=p.id AND s.user_id=${uid}) AS saved
    FROM playlists p JOIN users u ON u.id=p.user_id WHERE p.id=${id}`;
  const p = r[0]; if (!p) return null;
  const role: Role | null = uid && p.user_id === uid ? 'owner' : p.is_collab ? 'collab' : p.is_public ? 'viewer' : null;
  return role ? { role, pl: p } : null;
}
export const canEdit = (r: Role) => r === 'owner' || r === 'collab';
export const newSlug = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
export const esc = (s: string) => s.replace(/[\\%_]/g, (c) => '\\' + c);
