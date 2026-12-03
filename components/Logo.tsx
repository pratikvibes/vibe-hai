/* Brand logo. "word" = icon + Vibe Hai (wide screens), and the icon alone on phones (swapped in CSS at 900px).
   "mark" = the icon only. Both are crisp SVG files in /public, so there is nothing to load or animate. */
export default function Logo({ kind = 'word', className = '' }: { kind?: 'word' | 'mark'; className?: string }) {
  if (kind === 'mark') {
    return <span className={`logo mark ${className}`}><img src="/logo-mark.svg" alt="Vibe Hai" width={64} height={64} /></span>;
  }
  return (
    <span className={`logo word ${className}`}>
      <img className="logo-big" src="/logo-wordmark.svg" alt="Vibe Hai" width={177} height={44} />
      <img className="logo-small" src="/logo-mark.svg" alt="" aria-hidden="true" width={64} height={64} />
    </span>
  );
}
