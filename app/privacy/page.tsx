import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="sys-page">
      <article className="legal-card">
        <h1>Privacy</h1>
        <p>Vibe Hai stores only your account credentials, playlists, liked songs, listening queue, and listening history for Wrapped stats. You can clear your listening history or delete your account permanently at any time in Settings.</p>
        <div><Link className="btn" href="/">Back to player</Link></div>
      </article>
    </main>
  );
}
