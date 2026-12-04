import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event,
  State,
} from 'react-native-track-player';
import { endpoints } from '@/api/endpoints';
import type { T } from '@/api/types';
import type { PlayerBridge } from '@/state/playerStore';

let initialized = false;
let initPromise: Promise<boolean> | null = null;
let loadedTrackId: string | null = null;

export async function setupTrackPlayer(): Promise<boolean> {
  if (initialized) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await TrackPlayer.setupPlayer({
        autoHandleInterruptions: true,
      });
      await TrackPlayer.updateOptions({
        android: {
          appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback,
        },
        capabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
        ],
        compactCapabilities: [
          Capability.SkipToPrevious,
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
        ],
        notificationCapabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
        ],
        progressUpdateEventInterval: 1,
      });
      initialized = true;
      return true;
    } catch {
      return false;
    }
  })();

  return initPromise;
}

export function createEngineBBridge(callbacks: {
  onPlaying: (v: boolean) => void;
  onBuffering: (v: boolean) => void;
  onProgress: (pos: number, dur: number) => void;
  onEnded: () => void;
  onError: (msg: string) => void;
}): { bridge: PlayerBridge; dispose: () => void } {
  const subs: { remove: () => void }[] = [];
  let disposed = false;
  let currentReqId = 0;

  setupTrackPlayer().then((ok) => {
    if (!ok || disposed) return;

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackState, (e) => {
        if (e.state === State.Playing) {
          callbacks.onPlaying(true);
          callbacks.onBuffering(false);
        } else if (e.state === State.Paused || e.state === State.Stopped) {
          callbacks.onPlaying(false);
          callbacks.onBuffering(false);
        } else if (e.state === State.Buffering || e.state === State.Loading) {
          callbacks.onBuffering(true);
        } else if (e.state === State.Ended) {
          callbacks.onPlaying(false);
          callbacks.onEnded();
        } else if (e.state === State.Error) {
          callbacks.onPlaying(false);
          callbacks.onBuffering(false);
          callbacks.onError('Stream error. Trying next or tap retry.');
        }
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
        callbacks.onProgress(e.position || 0, e.duration || 0);
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
        callbacks.onEnded();
      })
    );
  });

  const loadTrack = async (t: T, startSeconds = 0, autoplay = true) => {
    const reqId = ++currentReqId;
    const ready = await setupTrackPlayer();
    if (!ready || disposed) {
      throw new Error('Native audio player unavailable');
    }

    callbacks.onBuffering(autoplay);
    const ticket = await endpoints.streamTicket(t.id);
    if (disposed || reqId !== currentReqId) return;

    if (!ticket.ok || !ticket.url) {
      callbacks.onBuffering(false);
      throw new Error(ticket.error || 'Could not get audio stream');
    }

    await TrackPlayer.reset();
    await TrackPlayer.add({
      id: t.id,
      url: ticket.url,
      title: t.title,
      artist: t.artist,
      artwork: t.thumb,
      duration: t.duration || undefined,
    });
    loadedTrackId = t.id;

    if (startSeconds > 1) {
      await TrackPlayer.seekTo(startSeconds);
    }
    if (autoplay) {
      await TrackPlayer.play();
      callbacks.onPlaying(true);
    } else {
      callbacks.onPlaying(false);
      callbacks.onBuffering(false);
    }
  };

  const bridge: PlayerBridge = {
    loadAndPlay: loadTrack,
    play: async () => {
      if (!loadedTrackId) return;
      await TrackPlayer.play();
    },
    pause: async () => {
      await TrackPlayer.pause();
    },
    seekTo: async (s: number) => {
      await TrackPlayer.seekTo(s);
    },
    setVolume: async (vol: number) => {
      await TrackPlayer.setVolume(Math.max(0, Math.min(1, vol / 100)));
    },
    stop: async () => {
      loadedTrackId = null;
      await TrackPlayer.reset().catch(() => {});
    },
  };

  return {
    bridge,
    dispose: () => {
      disposed = true;
      subs.forEach((s) => s.remove());
    },
  };
}
