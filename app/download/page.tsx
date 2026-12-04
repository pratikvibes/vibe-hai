import type { Metadata } from 'next';
import DownloadView from '@/components/DownloadView';
import './download.css';

export const metadata: Metadata = { title: 'Get the app · Vibe Hai', description: 'Download Vibe Hai for Android or install it from your browser.' };
export default function Page() { return <DownloadView />; }