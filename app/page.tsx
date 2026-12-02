'use client';
import { useEffect, useState } from 'react';
import Auth from '@/components/Auth';
import App from '@/components/App';
import Logo from '@/components/Logo';

export default function Page() {
  const [user, setUser] = useState<any>(undefined);
  useEffect(() => {
    fetch('/api/auth/me').then((r) => r.json()).then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);
  if (user === undefined) return <div className="boot"><Logo kind="mark" reveal /></div>;
  return user ? <App user={user} onUser={setUser} onLogout={() => setUser(null)} /> : <Auth onAuth={setUser} />;
}
