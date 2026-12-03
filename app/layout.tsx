import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter, Pixelify_Sans } from 'next/font/google';

/* Two voices: Pixelify Sans for titles, labels and numbers; Inter for anything you read. */
const sans = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--f-sans', display: 'swap' });
const display = Pixelify_Sans({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--f-display', display: 'swap' });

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
    <html lang="en" style={{ colorScheme: 'dark' }}>
      <body className={`${sans.variable} ${display.variable}`}>{children}</body>
    </html>
  );
}
