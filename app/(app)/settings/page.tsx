'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { useApp } from '@/components/AppProvider';

const ITEMS = [
  { href: '/settings/profile', label: 'Profile', sub: 'Name, username, email, and photo', icon: 'edit' },
  { href: '/settings/password', label: 'Password', sub: 'Change your password', icon: 'eye' },
  { href: '/settings/playback', label: 'Playback', sub: 'Autoplay preferences', icon: 'play' },
  { href: '/settings/data', label: 'Your data', sub: 'History, logout, and account removal', icon: 'trash' },
  { href: '/shortcuts', label: 'Keyboard shortcuts', sub: 'Controls on a keyboard', icon: 'keyboard' },
  { href: '/about', label: 'About', sub: 'About Vibe Hai', icon: 'info' },
];

export default function SettingsIndexPage() {
  const router = useRouter();
  const { mob } = useApp();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    document.title = 'Settings · Vibe Hai';
    const isMob = window.matchMedia('(max-width: 899.98px)').matches;
    if (!isMob) {
      router.replace('/settings/profile');
    } else {
      setChecked(true);
    }
  }, [router, mob]);

  if (!checked && !mob) return null;

  return (
    <div className="menu-list">
      {ITEMS.map((item) => (
        <Link key={item.href} href={item.href} className="menu-row">
          <Icon n={item.icon} size={20} />
          <div>
            <b>{item.label}</b>
            <span>{item.sub}</span>
          </div>
          <Icon n="right" size={18} />
        </Link>
      ))}
    </div>
  );
}
