import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '@/state/playerStore';

/**
 * Runs inside the Android foreground service (also with the screen locked / app in background).
 * Routes notification, lock-screen, Bluetooth/headset, and audio-duck events directly into
 * playerStore so the active YouTube WebView and silent notification companion stay in sync.
 */
export async function playbackService() {
  let ducked = false;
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
    usePlayerStore.getState().next(false).catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    usePlayerStore.getState().prev().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (ev) => {
    usePlayerStore.getState().seekTo(ev.position).catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteDuck, (ev) => {
    const store = usePlayerStore.getState();
    if (ev.permanent || ev.paused) {
      if (store.playing) {
        pausedByDuck = !ev.permanent;
        store.pause().catch(() => {});
      }
      return;
    }
    if (ev.ducking) {
      ducked = true;
      store.setTemporaryVolume(Math.min(20, Math.round(store.vol * 0.25)));
      return;
    }
    if (ducked) {
      ducked = false;
      store.setTemporaryVolume(null);
    }
    if (pausedByDuck) {
      pausedByDuck = false;
      store.play().catch(() => {});
    }
  });
}
