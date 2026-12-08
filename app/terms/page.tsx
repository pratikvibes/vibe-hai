import Link from 'next/link';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Terms',
  description: 'Terms of use for Vibe Hai.',
  path: '/terms',
});
export default function Page() {
  return (
    <main className="sys legal">
      <h1>Terms</h1>
      <p>Vibe Hai is provided as is, for personal use. Music is played through YouTube and stays subject to its terms. Be kind with the service and keep your login to yourself.</p>
      <div className="sys-actions"><Link className="btn" href="/login">Back to log in</Link></div>
    </main>
  );
}
