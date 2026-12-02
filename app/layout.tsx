import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter, Pixelify_Sans } from 'next/font/google';

/* Two voices (Music2D look):
   Pixelify Sans - titles, labels, chips, big numbers: the pixel type
   Inter         - small body text (artist names, descriptions, lyrics) */
const sans = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--f-sans', display: 'swap' });
const display = Pixelify_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--f-display', display: 'swap' });

export const metadata: Metadata = { title: 'Vibe Hai', description: 'Your music. Your queue. Your vibe.' };
export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'dark' }}>
      <body className={`${sans.variable} ${display.variable}`}>{children}</body>
    </html>
  );
}