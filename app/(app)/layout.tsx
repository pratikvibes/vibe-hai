import AppProvider from '@/components/AppProvider';
import AppShell from '@/components/AppShell';

/* The persistent shell: the player, queue and dialogs live here and never unmount. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppProvider><AppShell>{children}</AppShell></AppProvider>;
}
