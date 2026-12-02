'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import Settings from '@/components/Settings';
import { useApp } from '@/components/AppProvider';

export default function SettingsPasswordPage() {
  const { user, setUser, say, logout, autoplay, setAutoplay } = useApp();

  useEffect(() => {
    document.title = 'Password · Settings · Vibe Hai';
  }, []);

  return (
    <>
      <Link href="/settings" className="back" style={{ marginTop: 0, marginBottom: 14 }}>
        <Icon n="back" size={16} />
        Settings
      </Link>
      <Settings
        user={user}
        onUser={setUser}
        say={say}
        onLogout={logout}
        autoplay={autoplay}
        setAutoplay={setAutoplay}
        section="password"
      />
    </>
  );
}
