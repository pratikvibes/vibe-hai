'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from '@/components/Icon';

const LINKS = [
  { href: '/settings/profile', label: 'Profile', icon: 'edit' },
  { href: '/settings/password', label: 'Password', icon: 'eye' },
  { href: '/settings/playback', label: 'Playback', icon: 'play' },
  { href: '/settings/data', label: 'Your data', icon: 'trash' },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <>
      <h1 className="title">Settings</h1>
      <div className="set-shell">
        <nav className="set-nav" aria-label="Settings sections">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className="set-nav-item"
                aria-current={active ? 'page' : undefined}
              >
                <Icon n={l.icon} size={18} />
                <span>{l.label}</span>
              </Link>
            );
          })}
          <div className="set-nav-sep" role="separator" />
          <Link href="/shortcuts" className="set-nav-item" aria-current={pathname === '/shortcuts' ? 'page' : undefined}>
            <Icon n="keyboard" size={18} />
            <span>Keyboard shortcuts</span>
          </Link>
          <Link href="/about" className="set-nav-item">
            <Icon n="info" size={18} />
            <span>About</span>
          </Link>
        </nav>
        <div>{children}</div>
      </div>
    </>
  );
}
