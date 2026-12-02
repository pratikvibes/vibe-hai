'use client';
import Link from 'next/link';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="sys-page">
      <div className="sys-card">
        <h1 className="title" style={{ margin: 0 }}>Something skipped.</h1>
        <p className="mute">An unexpected error interrupted playback.</p>
        <div className="sys-actions">
          <button className="btn solid" onClick={() => reset()}>Try again</button>
          <Link className="btn" href="/">Go home</Link>
        </div>
      </div>
    </main>
  );
}
