import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '@/state/playerStore';

/**
 * Runs inside the Android foreground service (also with the screen locked / app in background).
 * It only reacts to notification / lock-screen / headset buttons. Play-state syncing (including audio
 * focus ducking, which autoHandleInterruptions already handles natively) lives in engineB.ts.
 */
export async function playbackService() {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    usePlayerStore.getState().setPlaying(true);
    TrackPlayer.play().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    usePlayerStore.getState().setPlaying(false);
    TrackPlayer.pause().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    usePlayerStore.getState().setPlaying(false);
    TrackPlayer.pause().catch(() => {});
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
