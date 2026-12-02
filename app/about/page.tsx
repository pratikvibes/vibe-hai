import Link from 'next/link';
import Logo from '@/components/Logo';

export default function AboutPage() {
  return (
    <main className="sys-page">
      <article className="legal-card">
        <div style={{ width: 140 }}><Logo kind="word" /></div>
        <h1>About Vibe Hai</h1>
        <p>Your music. Your queue. Your vibe. Search any song as you type, build playlists up to 500 songs with custom covers, follow time-synced lyrics, and track your Wrapped stats.</p>
        <div><Link className="btn" href="/">Back to player</Link></div>
      </article>
    </main>
  );
}
