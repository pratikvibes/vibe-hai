import type { Metadata } from 'next';
import AuthForm from '@/components/AuthForm';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Log in',
  description: 'Log in to Vibe Hai to access your queues, synced lyrics, playlists, and Wrapped.',
  path: '/login',
});
export default function Page() { return <AuthForm mode="login" />; }
