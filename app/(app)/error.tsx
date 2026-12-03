'use client';
import Link from 'next/link';

/* An error on one page is caught HERE, inside the app frame, so the player (and the music) keeps going.
   The root app/error.tsx sits above the shell and would unmount it. */
export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="sys" style={{ minHeight: '50dvh' }} role="alert">
      <p className="sys-code">Oops</p>
      <h1>Something skipped.</h1>
      <p className="mute">This page hit a problem. Your music is not affected.</p>
      <div className="sys-actions"><button className="btn solid" onClick={() => reset()}>Try again</button><Link className="btn" href="/">Go home</Link></div>
    </div>
  );
}
