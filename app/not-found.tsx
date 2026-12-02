import Link from 'next/link';
import CdPlayer from '@/components/CdPlayer';

export default function NotFound() {
  return (
    <main className="sys-page">
      <div className="sys-card">
        <div className="sys-code">404</div>
        <div className="sys-cd">
          <CdPlayer track={null} playing={false} />
        </div>
        <p className="mute">This track isn&apos;t on the record.</p>
        <div className="sys-actions">
          <Link className="btn solid" href="/">Go home</Link>
          <Link className="btn" href="/search">Search</Link>
        </div>
      </div>
    </main>
  );
}
