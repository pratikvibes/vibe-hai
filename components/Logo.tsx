// Big logo on desktop, small transparent earbuds icon on phones (swapped in CSS at 900px).
export default function Logo({ kind = 'word', reveal = false, className = '' }: { kind?: 'word' | 'mark'; reveal?: boolean; className?: string }) {
  return (
    <span className={`logo${reveal ? ' reveal' : ''} ${className}`}>
      <img className="logo-big" src={kind === 'word' ? '/logo-wordmark.png' : '/logo-mark.png'} alt="Vibe Hai" />
      <img className="logo-small" src="/logo-icon.png" alt="" aria-hidden="true" />
    </span>
  );
}
