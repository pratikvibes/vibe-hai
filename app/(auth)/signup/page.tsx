import type { Metadata } from 'next';
import AuthForm from '@/components/AuthForm';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Sign up',
  description: 'Create a free Vibe Hai account for custom playlists, synced lyrics, smart queues, and Wrapped.',
  path: '/signup',
});
export default function Page() { return <AuthForm mode="signup" />; }
