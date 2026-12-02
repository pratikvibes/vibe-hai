import './globals.css';
import { Silkscreen, Space_Mono } from 'next/font/google';
const pixel = Silkscreen({ weight: ['400', '700'], subsets: ['latin'], variable: '--f-pixel' });
const mono = Space_Mono({ weight: ['400', '700'], subsets: ['latin'], variable: '--f-mono' });
export const metadata = { title: 'Vibe Hai', description: 'Your music. Your queue. Your vibe.' };
export const viewport = { themeColor: '#000000' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={`${pixel.variable} ${mono.variable}`}>{children}</body></html>;
}
