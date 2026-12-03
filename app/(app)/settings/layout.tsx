'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from '@/components/Icon';
import { useTitle } from '@/components/AppProvider';

const ITEMS = [
  { href: '/settings/profile', label: 'Profile', icon: 'user', desc: 'Photo, name, username and email' },
  { href: '/settings/password', label: 'Password', icon: 'lock', desc: 'Change your password' },
  { href: '/settings/playback', label: 'Playback', icon: 'sliders', desc: 'Autoplay' },
  { href: '/settings/data', label: 'Your data', icon: 'data', desc: 'History, log out, delete account' },
  { href: '/shortcuts', label: 'Keyboard shortcuts', icon: 'keys', desc: 'Play, skip, like and search from the keyboard', extra: true },
  { href: '/info/about', label: 'About', icon: 'info', desc: 'Vibe Hai', extra: true },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const index = path === '/settings';
  useTitle('Settings · Vibe Hai');
  return (
    <>
      <h1 className="title">Settings</h1>
      <div className={'setl' + (index ? ' index' : '')}>
        <nav className="setnav" aria-label="Settings">
          {ITEMS.map((n) => (
            <Link key={n.href} href={n.href} className={n.extra ? 'extra' : ''} aria-current={path === n.href ? 'page' : undefined}>
              <Icon n={n.icon} size={20} /><span><b>{n.label}</b><small>{n.desc}</small></span><Icon n="right" size={18} />
            </Link>
          ))}
        </nav>
        <section className="setbody">
          {!index && <Link className="back setback" href="/settings"><Icon n="left" size={18} />Settings</Link>}
          {children}
        </section>
      </div>
    </>
  );
}
