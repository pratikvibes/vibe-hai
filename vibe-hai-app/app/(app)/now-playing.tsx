import { useEffect } from 'react';
import { router } from 'expo-router';
import { useAppStore } from '@/state/appStore';

/**
 * The full-screen player lives as a persistent slide-up backdrop sheet in (app)/_layout.tsx
 * (matching mobile web). Navigating here directly simply opens the sheet and pops back.
 */
export default function NowPlayingRoute() {
  const setNowPlayingOpen = useAppStore((s) => s.setNowPlayingOpen);

  useEffect(() => {
    setNowPlayingOpen(true);
    if (router.canGoBack()) router.back();
    else router.replace('/(app)');
  }, [setNowPlayingOpen]);

  return null;
}
