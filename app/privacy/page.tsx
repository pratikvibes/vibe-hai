import Link from 'next/link';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Privacy',
  description: 'How Vibe Hai handles your account, playlists, queue, and listening history.',
  path: '/privacy',
});
export default function Page() {
  return (
    <main className="sys legal">
      <h1>Privacy</h1>
      <p>Vibe Hai stores your account (email, username, password hash), likes, playlists, queue and listening history so the app can work for you. Your listening history is only used for your queue and your Wrapped. You can clear it, or delete your account and everything with it, in Settings.</p>
      <div className="sys-actions"><Link className="btn" href="/login">Back to log in</Link></div>
    </main>
  );
}
