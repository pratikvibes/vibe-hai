import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Figtree } from 'next/font/google';

/* Figtree is the closest free match to Spotify's Circular font. */
const sans = Figtree({ subsets: ['latin'], weight: ['300', '400', '500', '600', '700', '800', '900'], variable: '--f-sans', display: 'swap' });

export const metadata: Metadata = { title: 'Vibe Hai', description: 'Your music. Your queue. Your vibe.' };
export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'dark' }}>
      <body className={sans.variable}>{children}</body>
    </html>
  );
}
