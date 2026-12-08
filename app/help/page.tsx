import type { Metadata } from 'next';
import HelpView from '@/components/HelpView';

export const metadata: Metadata = {
  title: 'Help & Contact · Vibe Hai',
  description: 'Get answers to common questions or send a message to Vibe Hai.',
};

export default function Page() {
  return <HelpView />;
}
