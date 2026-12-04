'use client';
import { useTitle } from '@/components/AppProvider';

/* One page, no sidebar: Settings.tsx stacks every card and the page just scrolls. */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  useTitle('Settings · Vibe Hai');
  return (
    <>
      <h1 className="title">Settings</h1>
      <div className="setone">{children}</div>
    </>
  );
}