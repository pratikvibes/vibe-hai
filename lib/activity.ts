import { sql } from '@/lib/db';
export type Kind = 'playlist_created' | 'playlist_deleted' | 'followed_you' | 'you_followed' | 'collab_joined' | 'collab_added_you';
/** Writes one line into somebody's bell feed. Never throws: a missing feed must not break the action itself. */
export async function log(userId: number, kind: Kind, actorId: number | null = null, playlistId: number | null = null, playlistName: string | null = null) {
  try { await sql`INSERT INTO activity(user_id,actor_id,kind,playlist_id,playlist_name) VALUES(${userId},${actorId},${kind},${playlistId},${playlistName})`; } catch {}
}
