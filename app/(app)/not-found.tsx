import Link from 'next/link';

/* Missing playlist / page: shown inside the app frame so the music keeps playing. */
export default function AppNotFound() {
  return (
    <div className="sys" style={{ minHeight: '50dvh' }}>
      <p className="sys-code">404</p>
      <h1>This track isn&apos;t on the record.</h1>
      <div className="sys-actions"><Link className="btn solid" href="/">Go home</Link><Link className="btn" href="/search">Search</Link></div>
    </div>
  );
}
