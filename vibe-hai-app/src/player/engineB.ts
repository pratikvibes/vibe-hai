import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event,
  RepeatMode,
  State,
} from 'react-native-track-player';
import { endpoints } from '@/api/endpoints';
import type { T } from '@/api/types';
import type { PlayerBridge } from '@/state/playerStore';

/**
 * Engine B = native ExoPlayer through react-native-track-player.
 * It runs inside an Android foreground service (media notification + lock screen controls),
 * so audio keeps playing with the screen off, the app in the background or swiped away.
 *
 * Reliability rules this file follows:
 *  - the NEXT song is queued natively ~10 s into the current one, so a track change at the end of a
 *    song never needs JavaScript (Android 12+ may refuse to restart a foreground service from the
 *    background after TrackPlayer.reset()).
 *  - tracks are swapped with load() instead of reset()+add() whenever possible (service never stops).
 *  - one ended-event per song (State.Ended and PlaybackQueueEnded used to both fire -> songs skipped).
 *  - a failing stream URL is retried once through the fallback URL before the song is given up.
 */

let initialized = false;
let initPromise: Promise<boolean> | null = null;
let loadedTrackId: string | null = null;

export async function setupTrackPlayer(): Promise<boolean> {
  if (initialized) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      try {
        await TrackPlayer.setupPlayer({
          autoHandleInterruptions: true,
          // seconds of audio ExoPlayer keeps buffered: enough to ride out short network drops with a locked screen
          minBuffer: 30,
          maxBuffer: 120,
          backBuffer: 20,
          playBuffer: 2.5,
        } as any);
      } catch (e: any) {
        // fast refresh / second call -> already set up, that is fine
        if (!/already been initialized|already initialized/i.test(String(e?.message || e))) throw e;
      }
      await TrackPlayer.updateOptions({
        android: {
          appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback,
          // keep the foreground service alive while we fetch the next stream URL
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
      initialized = true;
      return true;
    } catch {
      initPromise = null; // allow a later retry instead of failing forever
      return false;
    }
  })();

  return initPromise;
}

type Ticket = { url: string; fallbackUrl?: string | null };

async function getTicket(t: T): Promise<Ticket> {
  let lastErr = 'Could not get audio stream';
  const waits = [0, 700, 1600];
  for (let i = 0; i < waits.length; i++) {
    if (waits[i]) await new Promise((r) => setTimeout(r, waits[i]));
    try {
      const d = await endpoints.streamTicket(t.id, { title: t.title, artist: t.artist, duration: t.duration || 0 });
      if (d.ok && d.url) return { url: d.url, fallbackUrl: d.fallbackUrl };
      lastErr = d.error || lastErr;
    } catch (e: any) {
      lastErr = e?.message || lastErr;
    }
  }
  throw new Error(lastErr);
}

const toTrack = (t: T, url: string) => ({
  id: t.id,
  url,
  title: t.title,
  artist: t.artist,
  artwork: t.thumb,
  duration: t.duration || undefined,
});

export function createEngineBBridge(callbacks: {
  onPlaying: (v: boolean) => void;
  onBuffering: (v: boolean) => void;
  onProgress: (pos: number, dur: number) => void;
  onEnded: () => void;
  onError: (msg: string) => void;
  /** the song that will play after the current one (null = unknown / shuffle undecided / repeat-one) */
  getNextForPreload?: () => T | null;
  /** native player moved on to the preloaded song by itself */
  onAdvance?: (trackId: string) => void;
}): { bridge: PlayerBridge; dispose: () => void } {
  const subs: { remove: () => void }[] = [];
  let disposed = false;
  let currentReqId = 0;

  // per-song state
  let current: T | null = null;
  let currentTicket: Ticket | null = null;
  let usedFallback = false;
  let endedFiredFor: string | null = null;
  let errorStreak = 0;
  let lastPos = 0;

  // preload state
  let preloadedId: string | null = null;
  let preloadedT: T | null = null;
  let preloadedTicket: Ticket | null = null;
  let preloading = false;
  let preloadTriedFor: string | null = null;
  let preloadTries = 0;

  const fireEnded = () => {
    if (!loadedTrackId || endedFiredFor === loadedTrackId) return;
    endedFiredFor = loadedTrackId;
    callbacks.onEnded();
  };

  const resetPreloadState = () => {
    preloadedId = null;
    preloadedT = null;
    preloadedTicket = null;
    preloading = false;
    preloadTriedFor = null;
    preloadTries = 0;
  };

  const trimPlayedTracks = async () => {
    try {
      const idx = await TrackPlayer.getActiveTrackIndex();
      if (typeof idx === 'number' && idx > 0) {
        await TrackPlayer.remove(Array.from({ length: idx }, (_, i) => i));
      }
    } catch {}
  };

  const dropPreloaded = async () => {
    const id = preloadedId;
    preloadedId = null;
    preloadedT = null;
    preloadedTicket = null;
    preloadTriedFor = null;
    preloadTries = 0;
    if (!id) return;
    try {
      const q = await TrackPlayer.getQueue();
      const active = await TrackPlayer.getActiveTrackIndex();
      const at = q.findIndex((x, i) => x.id === id && i !== active);
      if (at >= 0) await TrackPlayer.remove(at);
    } catch {}
  };

  const maybePreload = async (position: number) => {
    if (disposed || preloading || preloadedId || !current || !callbacks.getNextForPreload) return;
    if (position < 8) return; // let the current song start first
    if (preloadTriedFor === current.id && preloadTries >= 3) return;

    const reqAtStart = currentReqId;
    const base = current.id;
    const next = callbacks.getNextForPreload();
    if (!next || next.id === base) return;

    preloading = true;
    preloadTriedFor = base;
    preloadTries += 1;
    try {
      const ticket = await getTicket(next);
      if (disposed || reqAtStart !== currentReqId || loadedTrackId !== base) return;
      await TrackPlayer.add(toTrack(next, ticket.url));
      preloadedId = next.id;
      preloadedT = next;
      preloadedTicket = ticket;
    } catch {
      // not fatal: normal JS-driven next() will still work
    } finally {
      preloading = false;
    }
  };

  const retryWithFallback = async (): Promise<boolean> => {
    if (!current || !currentTicket?.fallbackUrl || usedFallback) return false;
    usedFallback = true;
    const t = current;
    const pos = lastPos;
    const url = currentTicket.fallbackUrl;
    try {
      callbacks.onBuffering(true);
      await dropPreloaded();
      await TrackPlayer.reset();
      await TrackPlayer.add(toTrack(t, url));
      if (pos > 2) await TrackPlayer.seekTo(pos);
      await TrackPlayer.play();
      return true;
    } catch {
      return false;
    }
  };

  setupTrackPlayer().then((ok) => {
    if (!ok || disposed) return;

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackState, (e) => {
        if (e.state === State.Playing) {
          errorStreak = 0;
          callbacks.onPlaying(true);
          callbacks.onBuffering(false);
        } else if (e.state === State.Paused || e.state === State.Stopped) {
          callbacks.onPlaying(false);
          callbacks.onBuffering(false);
        } else if (e.state === State.Buffering || e.state === State.Loading) {
          callbacks.onBuffering(true);
        } else if (e.state === State.Ended) {
          callbacks.onPlaying(false);
          fireEnded();
        } else if (e.state === State.Error) {
          callbacks.onPlaying(false);
          callbacks.onBuffering(false);
        }
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackError, async () => {
        if (disposed) return;
        if (await retryWithFallback()) return;
        errorStreak += 1;
        callbacks.onPlaying(false);
        callbacks.onBuffering(false);
        if (errorStreak <= 2) {
          callbacks.onError('This song could not be streamed. Skipping…');
          fireEnded(); // move on to the next song instead of stalling
        } else {
          callbacks.onError('Stream failed. Check your connection or the server, then tap play to retry.');
        }
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
        lastPos = e.position || 0;
        callbacks.onProgress(e.position || 0, e.duration || 0);
        maybePreload(e.position || 0).catch(() => {});
      })
    );

    // Native gapless hand-over to the preloaded song (works with the screen locked, no JS needed for audio)
    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, (e) => {
        const id = e.track?.id;
        if (!id || !preloadedId || id !== preloadedId || id === loadedTrackId) return;
        loadedTrackId = id;
        current = preloadedT;
        currentTicket = preloadedTicket;
        endedFiredFor = null;
        usedFallback = false;
        lastPos = 0;
        resetPreloadState();
        callbacks.onAdvance?.(id);
        trimPlayedTracks();
      })
    );

    subs.push(
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
        fireEnded();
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
    errorStreak = 0;

    // Already queued natively (preloaded)? -> just jump to it, nothing to fetch.
    if (preloadedId === t.id && startSeconds <= 1) {
      try {
        const q = await TrackPlayer.getQueue();
        const at = q.findIndex((x) => x.id === t.id);
        if (at >= 0) {
          const tk = preloadedTicket;
          preloadedId = null; // so the active-track event is not treated as an automatic advance
          await TrackPlayer.skip(at);
          current = t;
          currentTicket = tk;
          loadedTrackId = t.id;
          endedFiredFor = null;
          usedFallback = false;
          lastPos = 0;
          resetPreloadState();
          trimPlayedTracks();
          if (autoplay) {
            await TrackPlayer.play();
            callbacks.onPlaying(true);
          } else {
            callbacks.onPlaying(false);
            callbacks.onBuffering(false);
          }
          return;
        }
      } catch {}
    }

    const ticket = await getTicket(t).catch((e) => {
      callbacks.onBuffering(false);
      throw e;
    });
    if (disposed || reqId !== currentReqId) return;

    current = t;
    currentTicket = ticket;
    usedFallback = false;
    endedFiredFor = null;
    lastPos = startSeconds;
    resetPreloadState();

    const track = toTrack(t, ticket.url);
    const queued = await TrackPlayer.getQueue().catch(() => []);
    let swapped = false;
    if (queued.length > 0 && typeof (TrackPlayer as any).load === 'function') {
      try {
        // replaces the current song but keeps the foreground service + notification alive
        await TrackPlayer.removeUpcomingTracks().catch(() => {});
        await (TrackPlayer as any).load(track);
        swapped = true;
      } catch {}
    }
    if (!swapped) {
      await TrackPlayer.reset();
      await TrackPlayer.add(track);
    }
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
      const st = await TrackPlayer.getPlaybackState().catch(() => null);
      if (st && (st.state === State.Ended || st.state === State.Error) && current) {
        await loadTrack(current, 0, true); // fresh ticket after an error / finished song
        return;
      }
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
      current = null;
      currentTicket = null;
      resetPreloadState();
      await TrackPlayer.reset().catch(() => {});
    },
    invalidatePreload: () => {
      dropPreloaded().catch(() => {});
    },
    setRepeatOne: (on: boolean) => {
      setupTrackPlayer()
        .then(async (ok) => {
          if (ok) await TrackPlayer.setRepeatMode(on ? RepeatMode.Track : RepeatMode.Off);
        })
        .catch(() => {});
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
