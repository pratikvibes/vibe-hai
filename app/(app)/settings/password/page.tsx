'use client';
import { useApp } from '@/components/AppProvider';
import Settings from '@/components/Settings';

export default function Page() {
  const { user, setUser, say, logout, autoplay, setAutoplay } = useApp();
  return <Settings section="password" user={user} onUser={setUser} say={say} onLogout={logout} autoplay={autoplay} setAutoplay={setAutoplay} />;
}
