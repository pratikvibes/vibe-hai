import Logo from '@/components/Logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth2">
      <aside className="auth2-brand" aria-hidden="false">
        <Logo kind="word" reveal />
        <div className="auth2-stage">
          <div className="auth2-cd">
            <div className="cdp on" role="img" aria-label="Vibe Hai vinyl disc">
              <div className="cdp-body">
                <div className="cdp-disc">
                  <div className="cdp-spin">
                    <div className="cdp-art" style={{ backgroundImage: 'url("/logo-icon.png")', backgroundSize: '58%' }} />
                    <i className="cdp-ring" />
                    <i className="cdp-hub" />
                  </div>
                  <i className="cdp-sheen" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
          <div className="auth2-eq" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        </div>
        <div className="auth2-foot">
          <p className="auth2-tag">Your music. Your queue. Your vibe.</p>
          <ul className="auth2-list">
            <li>Search any song as you type</li>
            <li>A queue that follows your taste</li>
            <li>Synced lyrics and your own Wrapped</li>
          </ul>
          <p className="auth2-copy">&copy; Vibe Hai</p>
        </div>
      </aside>
      <section className="auth2-form">{children}</section>
    </main>
  );
}
