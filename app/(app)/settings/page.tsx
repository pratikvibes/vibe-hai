'use client';
import Link from 'next/link';
import Icon from '@/components/Icon';
import Settings from '@/components/Settings';
import { useApp } from '@/components/AppProvider';

const LINKS = [
  { href: '/help', label: 'Help & Contact', icon: 'help' },
  { href: '/shortcuts', label: 'Keyboard shortcuts', icon: 'keys' },
  { href: '/download', label: 'Get the app', icon: 'download' },
  { href: '/info/about', label: 'About', icon: 'info' },
];

export default function Page() {
  const { user, setUser, say, logout, autoplay, setAutoplay } = useApp();
  return (
    <>
      <Settings section="all" user={user} onUser={setUser} say={say} onLogout={logout} autoplay={autoplay} setAutoplay={setAutoplay} />
      <nav className="set-links" aria-label="More">
        {LINKS.map((l) => <Link key={l.href} href={l.href}><Icon n={l.icon} size={20} /><b>{l.label}</b><Icon n="right" size={18} /></Link>)}
      </nav>
    </>
  );
}