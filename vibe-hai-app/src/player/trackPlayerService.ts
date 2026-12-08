import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '@/state/playerStore';
import { isDirectNativeActive } from './directEngine';

/**
 * Runs inside the Android foreground service (also with the screen locked / app in background).
 * Routes notification, lock-screen, and Bluetooth/headset controls directly into playerStore.
 *
 * Event.RemoteDuck is handled ONLY during native direct ExoPlayer playback (for phone calls,
 * voice notes, or other music apps). During WebView fallback mode it is intentionally ignored
 * so WebView claiming audio focus never causes TrackPlayer to pause YouTube.
 */
export async function playbackService() {
  let pausedByDuck = false;

  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    pausedByDuck = false;
    usePlayerStore.getState().play().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    pausedByDuck = false;
    usePlayerStore.getState().pause().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    pausedByDuck = false;
    usePlayerStore.getState().pause().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    pausedByDuck = false;
    usePlayerStore.getState().next(false).catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    pausedByDuck = false;
    usePlayerStore.getState().prev().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (ev) => {
    usePlayerStore.getState().seekTo(ev.position).catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteDuck, (ev) => {
    if (!isDirectNativeActive()) return;
    const store = usePlayerStore.getState();
    if (ev.permanent) {
      pausedByDuck = false;
      store.pause().catch(() => {});
    } else if (ev.paused) {
      if (store.playing) {
        pausedByDuck = true;
        store.pause().catch(() => {});
      }
    } else if (pausedByDuck) {
      pausedByDuck = false;
      store.play().catch(() => {});
    }
  });
}
