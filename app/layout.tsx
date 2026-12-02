import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Unbounded, DotGothic16 } from 'next/font/google';

/* Three voices:
   Bricolage Grotesque - the interface (song names, buttons, lyrics): friendly, a little quirky
   Unbounded           - titles and big numbers: wide and rounded, very Y2K
   DotGothic16         - the pixel LCD of the CD player */
const sans = Bricolage_Grotesque({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--f-sans', display: 'swap' });
const display = Unbounded({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--f-display', display: 'swap' });
const lcd = DotGothic16({ subsets: ['latin'], weight: '400', variable: '--f-lcd', display: 'swap' });

export const metadata: Metadata = { title: 'Vibe Hai', description: 'Your music. Your queue. Your vibe.' };
export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'dark' }}>
      <body className={`${sans.variable} ${display.variable} ${lcd.variable}`}>{children}</body>
    </html>
  );
}
