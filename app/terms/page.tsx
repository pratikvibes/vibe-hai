import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="sys-page">
      <article className="legal-card">
        <h1>Terms</h1>
        <p>Vibe Hai is a personal music player interface. Use it responsibly for personal listening and respect the terms of third-party audio and lyrics providers.</p>
        <div><Link className="btn" href="/">Back to player</Link></div>
      </article>
    </main>
  );
}
