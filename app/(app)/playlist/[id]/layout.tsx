/* Playlist pages load their songs in the browser (from /api/playlists/<id>), so the page itself never needs the server
   to render anything per playlist. Making the route static means tapping from one playlist to the next is served from
   cache, instantly, instead of a fresh server render each time. Many fast server renders in a row could fail, and when a
   page switch fails Next.js falls back to a full page reload, which restarted the player and stopped the music. */
export const dynamicParams = true;
export function generateStaticParams() { return []; }

export default function PlaylistLayout({ children }: { children: React.ReactNode }) { return <>{children}</>; }
