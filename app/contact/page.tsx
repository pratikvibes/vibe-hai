import type { Metadata } from 'next';
import HelpView from '@/components/HelpView';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Help & Contact',
  description: 'Get answers to common questions or send a message to Vibe Hai.',
  path: '/contact',
  canonicalPath: '/help',
});

export default function Page() {
  return <HelpView />;
}
