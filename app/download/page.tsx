import type { Metadata } from 'next';
import DownloadView from '@/components/DownloadView';
import { buildPageMetadata } from '@/lib/seo';
import './download.css';

export const metadata: Metadata = buildPageMetadata({
  title: 'Get the app',
  description: 'Download Vibe Hai for Android or install the web app on Chrome, Edge, and Safari.',
  path: '/download',
});
export default function Page() { return <DownloadView />; }