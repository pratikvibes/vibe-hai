'use client';
import Link from 'next/link';

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="sys">
      <p className="sys-code">Oops</p>
      <h1>Something skipped.</h1>
      <p className="mute">The page hit a problem. Your music is not affected.</p>
      <div className="sys-actions"><button className="btn solid" onClick={() => reset()}>Try again</button><Link className="btn" href="/">Go home</Link></div>
    </main>
  );
}
