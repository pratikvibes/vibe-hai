import Link from 'next/link';
import type { Metadata } from 'next';
import Logo from '@/components/Logo';
export const metadata: Metadata = { title: 'Not found · Vibe Hai' };

export default function NotFound() {
  return (
    <main className="sys">
      <div className="cdp stop" role="img" aria-label="Stopped disc"><div className="cdp-body"><div className="cdp-disc"><div className="cdp-spin"><div className="cdp-art brand-art" /><i className="cdp-grooves" /></div><i className="cdp-ring" /><i className="cdp-hub" /><i className="cdp-sheen" /></div></div></div>
      <p className="sys-code">404</p>
      <h1>This track isn&apos;t on the record.</h1>
      <div className="sys-actions"><Link className="btn solid" href="/">Go home</Link><Link className="btn" href="/search">Search</Link></div>
      <Logo kind="word" className="sys-logo" />
    </main>
  );
}
