import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '@/state/playerStore';

export async function playbackService() {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    usePlayerStore.getState().setPlaying(true);
    TrackPlayer.play().catch(() => {});
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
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

  TrackPlayer.addEventListener(Event.RemoteDuck, async (ev) => {
    if (ev.paused || ev.permanent) {
      usePlayerStore.getState().setPlaying(false);
      await TrackPlayer.pause().catch(() => {});
    } else if (!ev.paused) {
      usePlayerStore.getState().setPlaying(true);
      await TrackPlayer.play().catch(() => {});
    }
  });
}
