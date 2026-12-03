import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

/* One typeface for the whole app (Inter), so nothing ever looks mismatched.
   The variable class MUST sit on <html>: globals.css reads --f-sans on :root, and a variable
   declared on <body> is invisible there, which made every page fall back to Times. */
const sans = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--f-sans', display: 'swap' });

const DESC = 'Your music. Your queue. Your vibe.';
export const metadata: Metadata = {
  title: 'Vibe Hai',
  description: DESC,
  openGraph: { title: 'Vibe Hai', description: DESC, type: 'website', images: [{ url: '/icon-512.png', width: 512, height: 512 }] },
  twitter: { card: 'summary', title: 'Vibe Hai', description: DESC },
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Vibe Hai' },
};
export const viewport: Viewport = { themeColor: '#07070A', colorScheme: 'dark', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} style={{ colorScheme: 'dark' }}>
      <body>{children}</body>
    </html>
  );
}
