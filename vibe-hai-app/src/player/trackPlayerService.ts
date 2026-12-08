import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '@/state/playerStore';

/**
 * Runs inside the Android foreground service (also with the screen locked / app in background).
 * Routes notification, lock-screen, and Bluetooth/headset controls directly into playerStore
 * so the active YouTube WebView and silent notification companion stay in sync.
 *
 * Note: Intentionally does NOT pause playerStore on Event.RemoteDuck — when our own YouTube
 * WebView starts audio inside the same app, Android sends AUDIOFOCUS_LOSS (RemoteDuck) to
 * TrackPlayer, which would otherwise make TrackPlayer pause YouTube! Real external audio
 * interruptions (calls, other apps) already pause Chromium WebView's audio natively.
 */
export async function playbackService() {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    usePlayerStore.getState().play().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    usePlayerStore.getState().pause().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    usePlayerStore.getState().pause().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    usePlayerStore.getState().next(false).catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    usePlayerStore.getState().prev().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (ev) => {
    usePlayerStore.getState().seekTo(ev.position).catch(() => {});
  });
}
