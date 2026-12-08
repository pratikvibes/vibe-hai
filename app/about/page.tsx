import Link from 'next/link';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'About',
  description: 'Learn about Vibe Hai: fast song search, smart autoplay queues, synced lyrics, playlists, and Wrapped.',
  path: '/about',
});
export default function Page() {
  return (
    <main className="sys legal">
      <h1>About</h1>
      <p>Vibe Hai is a solo music player: search any song as you type, a queue that follows your taste, synced lyrics, playlists and your own Wrapped. Songs play through the YouTube player.</p>
      <div className="sys-actions"><Link className="btn" href="/login">Back to log in</Link><Link className="btn solid" href="/download">Get the app</Link></div>
    </main>
  );
}
