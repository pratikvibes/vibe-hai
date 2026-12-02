'use client';
import { useEffect, useState } from 'react';
import Auth from '@/components/Auth';
import App from '@/components/App';
export default function Page() {
  const [user, setUser] = useState<any>(undefined);
  useEffect(() => { fetch('/api/auth/me').then((r) => r.json()).then((d) => setUser(d.user)).catch(() => setUser(null)); }, []);
  if (user === undefined) return <div className="boot"><img src="/logo-mark.png" alt="Vibe Hai" width={160} /></div>;
  return user ? <App user={user} onLogout={() => setUser(null)} /> : <Auth onAuth={setUser} />;
}
