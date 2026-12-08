import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event,
  RepeatMode,
  State,
} from 'react-native-track-player';
import type { T } from '@/api/types';
import { invalidateDirectAudio, resolveDirectAudio, type DirectAudioStream } from './innertube';

/**
 * Native Android ExoPlayer engine powered by on-device YouTube InnerTube direct audio streams.
 *
 * Runs inside Android's native foreground media service (react-native-track-player):
 *  - Plays uninterrupted in the background, when switching apps, and with the screen locked.
 *  - Provides real Spotify-style media notification, exact song duration, live seek bar, and headset controls.
 *  - Preloads the next song natively at ~8 s so track changes happen gaplessly even with the screen off.
 *  - If InnerTube resolution or ExoPlayer playback fails on a specific song, invokes onFallbackToWebView
 *    so PlayerHost seamlessly falls back to YouTube WebView without showing an error.
 */

let playerSetupDone = false;
let setupInFlight: Promise<boolean> | null = null;
let nativeDirectActive = false;

/** True when ExoPlayer is actively playing real audio (not the silent WebView companion). */
export function isDirectNativeActive(): boolean {
  return nativeDirectActive;
}

export async function ensureNativePlayerSetup(): Promise<boolean> {
  if (playerSetupDone) return true;
  if (setupInFlight) return setupInFlight;

  setupInFlight = (async () => {
    try {
      try {
        await TrackPlayer.setupPlayer({
          // Kept false so silent companion mode never gets auto-paused by WebView;
          // real interruptions during native direct playback are handled in trackPlayerService.ts.
          autoHandleInterruptions: false,
          minBuffer: 25,
          maxBuffer: 120,
          backBuffer: 20,
          playBuffer: 1.5,
        } as any);
      } catch (e: any) {
        if (!/already been initialized|already initialized/i.test(String(e?.message || e))) {
          throw e;
        }
      }
      await TrackPlayer.updateOptions({
        android: {
          appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback,
          alwaysPauseOnInterruption: false,
          stopForegroundGracePeriod: 30,
        } as any,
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
        progressUpdateEventInterval: 0.5,
      });
      playerSetupDone = true;
      return true;
    } catch {
      setupInFlight = null;
      return false;
    }
  })();

  return setupInFlight;
}

function buildNativeTrack(t: T, stream: DirectAudioStream) {
  return {
    id: t.id,
    url: stream.url,
    userAgent: stream.userAgent,
    headers: { 'User-Agent': stream.userAgent },
    contentType: stream.mimeType.split(';')[0] || 'audio/mp4',
    title: t.title || 'Vibe Hai',
    artist: t.artist || 'Vibe Hai',
    artwork: t.thumb || undefined,
    duration: stream.durationSec || t.duration || undefined,
  };
}

export type DirectEngineCallbacks = {
  onPlaying: (v: boolean) => void;
  onBuffering: (v: boolean) => void;
  onProgress: (cur: number, dur: number) => void;
  onEnded: () => void;
  getNextForPreload: () => T | null;
  onAdvance: (trackId: string) => void;
  onFallbackToWebView: (t: T, startSeconds: number, autoplay: boolean) => void;
};

export type DirectEngineController = {
  /** Try loading & playing via direct native ExoPlayer. Returns true if started natively, false to fall back. */
  tryLoadAndPlay: (t: T, startSeconds: number, autoplay: boolean, vol0to100: number) => Promise<boolean>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  seekTo: (s: number) => Promise<void>;
  setVolume: (vol0to100: number) => Promise<void>;
  stop: () => Promise<void>;
  deactivateForWebView: () => void;
  invalidatePreload: () => void;
  setRepeatOne: (on: boolean) => void;
  dispose: () => void;
};

export function createDirectEngine(cb: DirectEngineCallbacks): DirectEngineController {
  const subs: { remove: () => void }[] = [];
  let disposed = false;
  let reqSeq = 0;

  let current: T | null = null;
  let currentStream: DirectAudioStream | null = null;
  let loadedTrackId: string | null = null;
  let endedFiredFor: string | null = null;
  let retriedClientFor: string | null = null;
  let lastPos = 0;
  let lastVol = 80;
  let repeatOne = false;

  // Gapless background preload state
  let preloadedId: string | null = null;
  let preloadedT: T | null = null;
  let preloadedStream: DirectAudioStream | null = null;
  let preloading = false;
  let preloadTriedFor: string | null = null;
  let preloadTries = 0;

  const resetPreloadState = () => {
    preloadedId = null;
    preloadedT = null;
    preloadedStream = null;
    preloading = false;
    preloadTriedFor = null;
    preloadTries = 0;
  };

  const fireEnded = () => {
    if (!nativeDirectActive || !loadedTrackId || endedFiredFor === loadedTrackId) return;
    endedFiredFor = loadedTrackId;
    cb.onEnded();
  };

  const trimPlayed = async () => {
    try {
      const idx = await TrackPlayer.getActiveTrackIndex();
      if (typeof idx === 'number' && idx > 0) {
        await TrackPlayer.remove(Array.from({ length: idx }, (_, i) => i));
      }
    } catch {}
  };

  const dropPreloaded = async () => {
    const id = preloadedId;
    resetPreloadState();
    if (!id || !nativeDirectActive) return;
    try {
      const q = await TrackPlayer.getQueue();
      const active = await TrackPlayer.getActiveTrackIndex();
      const at = q.findIndex((x, i) => x.id === id && i !== active);
      if (at >= 0) await TrackPlayer.remove(at);
    } catch {}
  };

  const maybePreload = async (position: number) => {
    if (!nativeDirectActive || disposed || preloading || preloadedId || !current || repeatOne) return;
    if (position < 8) return;
    if (preloadTriedFor === current.id && preloadTries >= 2) return;

    const seqAtStart = reqSeq;
    const baseId = current.id;
    const nextT = cb.getNextForPreload();
    if (!nextT || nextT.id === baseId) return;

    preloading = true;
    preloadTriedFor = baseId;
    preloadTries += 1;
    try {
      const stream = await resolveDirectAudio(nextT.id);
      if (!stream || disposed || !nativeDirectActive || seqAtStart !== reqSeq || loadedTrackId !== baseId) {
        return;
      }
      await TrackPlayer.add(buildNativeTrack(nextT, stream));
      preloadedId = nextT.id;
      preloadedT = nextT;
      preloadedStream = stream;
    } catch {
      // Non-fatal: normal JS next() handles the transition when current track ends
    } finally {
      preloading = false;
    }
  };

  const loadIntoExoPlayer = async (
    t: T,
    stream: DirectAudioStream,
    startSeconds: number,
    autoplay: boolean,
    vol0to100: number
  ) => {
    const trackObj = buildNativeTrack(t, stream);
    const q = await TrackPlayer.getQueue().catch(() => []);
    let swapped = false;
    if (q.length > 0 && typeof (TrackPlayer as any).load === 'function') {
      try {
        await TrackPlayer.removeUpcomingTracks().catch(() => {});
        await (TrackPlayer as any).load(trackObj);
        swapped = true;
      } catch {}
    }
    if (!swapped) {
      await TrackPlayer.reset().catch(() => {});
      await TrackPlayer.add(trackObj);
    }
    await TrackPlayer.setRepeatMode(repeatOne ? RepeatMode.Track : RepeatMode.Off).catch(() => {});
    await TrackPlayer.setVolume(Math.max(0, Math.min(1, vol0to100 / 100))).catch(() => {});
    if (startSeconds > 1) {
      await TrackPlayer.seekTo(startSeconds).catch(() => {});
    }
    if (autoplay) {
      await TrackPlayer.play();
      cb.onPlaying(true);
    } else {
      await TrackPlayer.pause().catch(() => {});
      cb.onPlaying(false);
      cb.onBuffering(false);
    }
  };

  ensureNativePlayerSetup().then((ok) => {
    if (!ok || disposed) return;

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackState, (e) => {
        if (!nativeDirectActive || disposed) return;
        if (e.state === State.Playing) {
          cb.onPlaying(true);
          cb.onBuffering(false);
        } else if (e.state === State.Paused || e.state === State.Stopped) {
          cb.onPlaying(false);
          cb.onBuffering(false);
        } else if (e.state === State.Buffering || e.state === State.Loading) {
          cb.onBuffering(true);
        } else if (e.state === State.Ended) {
          cb.onPlaying(false);
          fireEnded();
        }
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackError, async () => {
        if (!nativeDirectActive || disposed || !current) return;
        const t = current;
        const failedClient = currentStream?.clientName;
        const resumePos = lastPos;

        // First retry once with an alternate InnerTube client (e.g. ANDROID_VR -> IOS)
        if (retriedClientFor !== t.id) {
          retriedClientFor = t.id;
          invalidateDirectAudio(t.id);
          const alt = await resolveDirectAudio(t.id, failedClient);
          if (alt && nativeDirectActive && current?.id === t.id && !disposed) {
            try {
              currentStream = alt;
              await loadIntoExoPlayer(t, alt, resumePos, true, lastVol);
              return;
            } catch {}
          }
        }

        // Seamless automatic fallback to YouTube WebView so the song still plays
        nativeDirectActive = false;
        loadedTrackId = null;
        resetPreloadState();
        cb.onFallbackToWebView(t, resumePos, true);
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
        if (!nativeDirectActive || disposed) return;
        lastPos = e.position || 0;
        cb.onProgress(e.position || 0, e.duration || currentStream?.durationSec || current?.duration || 0);
        maybePreload(e.position || 0).catch(() => {});
      })
    );

    // Native gapless transition to preloaded next song (works even with screen locked!)
    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, (e) => {
        if (!nativeDirectActive || disposed) return;
        const id = e.track?.id;
        if (!id || !preloadedId || id !== preloadedId || id === loadedTrackId) return;
        loadedTrackId = id;
        current = preloadedT;
        currentStream = preloadedStream;
        endedFiredFor = null;
        retriedClientFor = null;
        lastPos = 0;
        resetPreloadState();
        cb.onAdvance(id);
        trimPlayed();
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
        if (!nativeDirectActive || disposed) return;
        fireEnded();
      })
    );
  });

  return {
    tryLoadAndPlay: async (t, startSeconds, autoplay, vol0to100) => {
      const seq = ++reqSeq;
      lastVol = vol0to100;
      const ready = await ensureNativePlayerSetup();
      if (!ready || disposed || seq !== reqSeq) return false;

      // Fast path: already preloaded natively in ExoPlayer queue!
      if (nativeDirectActive && preloadedId === t.id && startSeconds <= 1) {
        try {
          const q = await TrackPlayer.getQueue();
          const at = q.findIndex((x) => x.id === t.id);
          if (at >= 0) {
            const st = preloadedStream;
            preloadedId = null;
            await TrackPlayer.skip(at);
            current = t;
            currentStream = st;
            loadedTrackId = t.id;
            endedFiredFor = null;
            retriedClientFor = null;
            lastPos = 0;
            resetPreloadState();
            trimPlayed();
            await TrackPlayer.setVolume(Math.max(0, Math.min(1, vol0to100 / 100))).catch(() => {});
            if (autoplay) {
              await TrackPlayer.play();
              cb.onPlaying(true);
            } else {
              await TrackPlayer.pause().catch(() => {});
              cb.onPlaying(false);
              cb.onBuffering(false);
            }
            return true;
          }
        } catch {}
      }

      if (autoplay) cb.onBuffering(true);
      const stream = await resolveDirectAudio(t.id);
      if (!stream || disposed || seq !== reqSeq) {
        return false;
      }

      try {
        nativeDirectActive = true;
        current = t;
        currentStream = stream;
        loadedTrackId = t.id;
        endedFiredFor = null;
        retriedClientFor = null;
        lastPos = startSeconds;
        resetPreloadState();
        await loadIntoExoPlayer(t, stream, startSeconds, autoplay, vol0to100);
        return true;
      } catch {
        nativeDirectActive = false;
        loadedTrackId = null;
        resetPreloadState();
        return false;
      }
    },

    play: async () => {
      if (!nativeDirectActive) return;
      const st = await TrackPlayer.getPlaybackState().catch(() => null);
      if (st && (st.state === State.Ended || st.state === State.Error) && current) {
        invalidateDirectAudio(current.id);
        const fresh = await resolveDirectAudio(current.id);
        if (fresh && nativeDirectActive && !disposed) {
          currentStream = fresh;
          await loadIntoExoPlayer(current, fresh, 0, true, lastVol);
          return;
        }
        nativeDirectActive = false;
        cb.onFallbackToWebView(current, 0, true);
        return;
      }
      await TrackPlayer.setVolume(Math.max(0, Math.min(1, lastVol / 100))).catch(() => {});
      await TrackPlayer.play();
    },

    pause: async () => {
      if (!nativeDirectActive) return;
      await TrackPlayer.pause();
    },

    seekTo: async (s) => {
      if (!nativeDirectActive) return;
      lastPos = s;
      await TrackPlayer.seekTo(s);
    },

    setVolume: async (vol0to100) => {
      lastVol = vol0to100;
      if (!nativeDirectActive) return;
      await TrackPlayer.setVolume(Math.max(0, Math.min(1, vol0to100 / 100)));
    },

    stop: async () => {
      reqSeq += 1;
      nativeDirectActive = false;
      loadedTrackId = null;
      current = null;
      currentStream = null;
      resetPreloadState();
      await TrackPlayer.reset().catch(() => {});
    },

    deactivateForWebView: () => {
      reqSeq += 1;
      nativeDirectActive = false;
      loadedTrackId = null;
      resetPreloadState();
    },

    invalidatePreload: () => {
      dropPreloaded().catch(() => {});
    },

    setRepeatOne: (on) => {
      repeatOne = on;
      if (!nativeDirectActive) return;
      TrackPlayer.setRepeatMode(on ? RepeatMode.Track : RepeatMode.Off).catch(() => {});
    },

    dispose: () => {
      disposed = true;
      nativeDirectActive = false;
      subs.forEach((s) => s.remove());
    },
  };
}
