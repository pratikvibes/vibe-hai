import Logo from '@/components/Logo';
import BrandCd from '@/components/BrandCd';

/* The brand panel lives in this layout, so switching /login <-> /signup never remounts it. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth2">
      <aside className="auth2-brand">
        <Logo kind="word" reveal />
        <div className="auth2-stage">
          <div className="auth2-cd"><BrandCd /></div>
          <div className="auth2-eq" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
        </div>
        <div className="auth2-foot">
          <p className="auth2-tag">Your music. Your queue. Your vibe.</p>
          <ul className="auth2-list"><li>Search any song as you type</li><li>A queue that follows your taste</li><li>Synced lyrics and your own Wrapped</li></ul>
          <p className="auth2-copy">&copy; Vibe Hai</p>
        </div>
      </aside>
      <section className="auth2-form">{children}</section>
    </main>
  );
}
