import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter, Pixelify_Sans } from 'next/font/google';

/* Two voices (Midnight Vinyl):
   Pixelify Sans - titles, labels, chips, big numbers: the pixel type
   Inter         - UI body text (song names in rows, artist names, descriptions, lyrics) */
const sans = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--f-sans', display: 'swap' });
const display = Pixelify_Sans({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--f-display', display: 'swap' });

export const metadata: Metadata = {
  title: 'Vibe Hai',
  description: 'Your music. Your queue. Your vibe.',
  openGraph: {
    title: 'Vibe Hai',
    description: 'Your music. Your queue. Your vibe.',
    type: 'website',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'Vibe Hai' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Vibe Hai',
  },
};

export const viewport: Viewport = {
  themeColor: '#07070A',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'dark' }}>
      <body className={`${sans.variable} ${display.variable}`}>{children}</body>
    </html>
  );
}