import Logo from '@/components/Logo';
import LyricWall from '@/components/LyricWall';
import './auth-wall.css';

/* The brand panel lives in this layout, so switching /login <-> /signup never remounts it. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth2">
      <aside className="auth2-brand wall">
        <LyricWall />
        <div className="wall-foot">
          <p className="auth2-tag">Your music. Your queue. Your vibe.</p>
          <p className="auth2-copy">&copy; Vibe Hai 2026</p>
        </div>
      </aside>
      <section className="auth2-form">
        <div className="auth2-wrap">
          <Logo kind="word" className="auth2-logo" />
          {children}
        </div>
      </section>
    </main>
  );
}