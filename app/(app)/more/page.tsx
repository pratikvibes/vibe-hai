'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { useApp } from '@/components/AppProvider';

const MORE_LINKS = [
  { href: '/wrapped', label: 'Your Wrapped', sub: 'Top songs, artists, and listening streak', icon: 'stats' },
  { href: '/import', label: 'Import from Spotify', sub: 'Bring in a public playlist', icon: 'import' },
  { href: '/settings', label: 'Settings', sub: 'Profile, password, playback, and data', icon: 'gear' },
  { href: '/shortcuts', label: 'Keyboard shortcuts', sub: 'Controls on a keyboard', icon: 'keyboard' },
  { href: '/about', label: 'About', sub: 'About Vibe Hai', icon: 'info' },
];

export default function MorePage() {
  const { user, logout } = useApp();
  const shown = user.display_name || user.username;
  const initial = (shown || '?')[0].toUpperCase();
  const avImg = user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined;
  const avCls = user.avatar ? ' img' : '';

  useEffect(() => {
    document.title = 'More · Vibe Hai';
  }, []);

  return (
    <>
      <h1 className="title">More</h1>
      <div className="set-card" style={{ marginBottom: 16 }}>
        <div className="dlg-user">
          <span className={'av' + avCls} style={avImg}>{!user.avatar && initial}</span>
          <div>
            <b>{shown}</b>
            <div className="small mute">{user.email}</div>
          </div>
        </div>
      </div>

      <div className="menu-list">
        {MORE_LINKS.map((item) => (
          <Link key={item.href} href={item.href} className="menu-row">
            <Icon n={item.icon} size={20} />
            <div>
              <b>{item.label}</b>
              <span>{item.sub}</span>
            </div>
            <Icon n="right" size={18} />
          </Link>
        ))}
        <button type="button" className="menu-row danger" onClick={logout}>
          <Icon n="logout" size={20} />
          <div style={{ textAlign: 'left' }}>
            <b>Log out</b>
            <span>Sign out of {user.email}</span>
          </div>
          <span />
        </button>
      </div>
    </>
  );
}
