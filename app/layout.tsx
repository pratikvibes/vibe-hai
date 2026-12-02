import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Bodoni_Moda, Archivo } from 'next/font/google';

const display = Bodoni_Moda({ subsets: ['latin'], style: ['normal', 'italic'], weight: ['400', '500', '700'], variable: '--f-display', display: 'swap' });
const sans = Archivo({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--f-sans', display: 'swap' });

export const metadata: Metadata = { title: 'Vibe Hai', description: 'Your music. Your queue. Your vibe.' };
export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'dark' }}>
      <body className={`${display.variable} ${sans.variable}`}>{children}</body>
    </html>
  );
}
