'use client';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';

const ROWS = [
  { href: '/me', label: 'My profile', icon: 'user' },
  { href: '/wrapped', label: 'Wrapped', icon: 'stats' },
  { href: '/import', label: 'Import from Spotify', icon: 'import' },
  { href: '/settings', label: 'Settings', icon: 'gear' },
  { href: '/shortcuts', label: 'Keyboard shortcuts', icon: 'keys' },
  { href: '/help', label: 'Help & Contact', icon: 'help' },
  { href: '/download', label: 'Get the app', icon: 'download' },
  { href: '/info/about', label: 'About', icon: 'info' },
];

export default function More() {
  const { user, logout } = useApp();
  useTitle('More · Vibe Hai');
  const shown = user.display_name || user.username;
  return (
    <>
      <div className="more-h">
        <span className={'av' + (user.avatar ? ' img' : '')} style={user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined}>{!user.avatar && (shown || '?')[0].toUpperCase()}</span>
        <div><b>{shown}</b><span className="mute small">{user.email}</span></div>
      </div>
      <nav className="more-l" aria-label="More">
        {ROWS.map((r) => <Link key={r.href} href={r.href === '/me' ? '/u/' + user.username : r.href}><Icon n={r.icon} size={20} /><b>{r.label}</b><Icon n="right" size={18} /></Link>)}
      </nav>
      <button className="more-out" onClick={logout}><Icon n="logout" size={20} />Log out</button>
    </>
  );
}
