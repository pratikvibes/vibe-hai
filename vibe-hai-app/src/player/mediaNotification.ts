import * as FileSystem from 'expo-file-system';
import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  RepeatMode,
  State,
} from 'react-native-track-player';
import type { T } from '@/api/types';

/**
 * Full-duration silent MP3 companion for Engine A (YouTube WebView).
 *
 * Why full-duration silent MP3 instead of a short looping WAV:
 *  - Android's MediaSession / ExoPlayer reads the real duration directly from the audio file,
 *    so matching the song's duration makes the notification show the exact song length (e.g. 3:42)
 *    with a working seek bar instead of a 4-second loop.
 *  - It never hits a 4-second loop boundary that can re-trigger ExoPlayer audio focus and pause WebView.
 *  - One valid MPEG-1 Layer III 32 kbps 48 kHz mono silent frame is exactly 96 bytes (24 ms,
 *    128 Base64 chars with zero padding), so a 3:30 song is only ~840 KB and builds in ~2 ms.
 */

// 96-byte MPEG-1 Layer III, 32 kbps, 48000 Hz, mono silent frame (0xFF 0xFB 0x14 0xC0 + 92x 0x00)
const SILENT_FRAME_B64 = '//sUwAAA' + 'A'.repeat(120);
const FRAME_SEC = 0.024; // 1152 samples / 48000 Hz
const MIN_DUR_SEC = 10;
const MAX_DUR_SEC = 1800; // cap at 30 min (~7.2 MB) so very long videos stay snappy
const FALLBACK_DUR_SEC = 240;

let slot = 0;

async function writeSilentMp3ForDuration(durationSec: number): Promise<string | null> {
  try {
    const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!dir) return null;
    const clamped = Math.max(MIN_DUR_SEC, Math.min(MAX_DUR_SEC, Math.round(durationSec)));
    const frames = Math.max(1, Math.ceil(clamped / FRAME_SEC));
    // Alternate between two filenames so ExoPlayer never caches the previous song's duration for the same URI
    slot = slot === 0 ? 1 : 0;
    const uri = `${dir}vh-silent-${slot}.mp3`;
    await FileSystem.writeAsStringAsync(uri, SILENT_FRAME_B64.repeat(frames), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return uri;
  } catch {
    return null;
  }
}

let companionReady = false;
let setupPromise: Promise<boolean> | null = null;
let loadedTrackId: string | null = null;
let loadedDurationSec = 0;
let loadedUsedFallback = false;
let opChain: Promise<void> = Promise.resolve();
let lastDriftCheckAt = 0;

function serialize(fn: () => Promise<void>): Promise<void> {
  opChain = opChain.then(fn, fn).catch(() => {});
  return opChain;
}

async function setupCompanion(): Promise<boolean> {
  if (companionReady) return true;
  if (setupPromise) return setupPromise;

  setupPromise = (async () => {
    try {
      try {
        await TrackPlayer.setupPlayer({
          autoHandleInterruptions: false,
        } as any);
      } catch (e: any) {
        if (!/already been initialized|already initialized/i.test(String(e?.message || e))) {
          throw e;
        }
      }
      await TrackPlayer.updateOptions({
        android: {
          appKilledPlaybackBehavior: AppKilledPlaybackBehavior.StopPlaybackAndRemoveNotification,
          alwaysPauseOnInterruption: false,
          stopForegroundGracePeriod: 15,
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
      });
      companionReady = true;
      return true;
    } catch {
      setupPromise = null;
      return false;
    }
  })();

  return setupPromise;
}

async function applyPlayingState(playing: boolean): Promise<void> {
  if (!loadedTrackId) return;
  try {
    const st = await TrackPlayer.getPlaybackState().catch(() => null);
    const isPlaying = st?.state === State.Playing;
    if (playing && !isPlaying) {
      await TrackPlayer.setVolume(0);
      await TrackPlayer.play();
    } else if (!playing && (isPlaying || st?.state === State.Buffering || st?.state === State.Loading)) {
      await TrackPlayer.pause();
    }
  } catch {}
}

/**
 * Load or update the full-duration silent companion track so the Android media notification
 * displays the song's real duration, artwork, title, artist, and live progress bar.
 */
export function syncNotificationTrack(
  t: T,
  playing: boolean,
  startSeconds = 0,
  overrideDuration?: number
): Promise<void> {
  return serialize(async () => {
    const ok = await setupCompanion();
    if (!ok) return;

    const rawDur = overrideDuration && overrideDuration > 0 ? overrideDuration : t.duration || 0;
    const usedFallback = rawDur <= 0;
    const targetDur = Math.max(
      MIN_DUR_SEC,
      Math.min(MAX_DUR_SEC, Math.round(usedFallback ? FALLBACK_DUR_SEC : rawDur))
    );

    const sameTrack = loadedTrackId === t.id;
    const needsDurationUpgrade =
      sameTrack && loadedUsedFallback && !usedFallback && Math.abs(targetDur - loadedDurationSec) >= 3;

    if (!sameTrack || needsDurationUpgrade) {
      const uri = await writeSilentMp3ForDuration(targetDur);
      if (!uri) return;

      const trackObj = {
        id: `vh-silent-${t.id}`,
        url: uri,
        title: t.title || 'Vibe Hai',
        artist: t.artist || 'Vibe Hai',
        artwork: t.thumb || undefined,
        duration: targetDur,
      };

      try {
        const q = await TrackPlayer.getQueue().catch(() => []);
        let swapped = false;
        if (q.length > 0 && typeof (TrackPlayer as any).load === 'function') {
          try {
            await (TrackPlayer as any).load(trackObj);
            swapped = true;
          } catch {}
        }
        if (!swapped) {
          await TrackPlayer.reset().catch(() => {});
          await TrackPlayer.add(trackObj);
        }
        await TrackPlayer.setRepeatMode(RepeatMode.Off);
        await TrackPlayer.setVolume(0);
        if (startSeconds > 0.5) {
          await TrackPlayer.seekTo(Math.min(startSeconds, targetDur - 1)).catch(() => {});
        }
        loadedTrackId = t.id;
        loadedDurationSec = targetDur;
        loadedUsedFallback = usedFallback;
      } catch {
        return;
      }
    }

    await applyPlayingState(playing);
  });
}

/** Update only the Play/Pause state on the notification without reloading audio. */
export function syncNotificationPlaying(playing: boolean): Promise<void> {
  return serialize(async () => {
    if (!companionReady || !loadedTrackId) return;
    await applyPlayingState(playing);
  });
}

/** Immediately jump the notification seek bar to match an explicit user seek. */
export function syncNotificationPosition(seconds: number): Promise<void> {
  return serialize(async () => {
    if (!companionReady || !loadedTrackId) return;
    const clamped = Math.max(0, loadedDurationSec > 1 ? Math.min(seconds, loadedDurationSec - 1) : seconds);
    await TrackPlayer.seekTo(clamped).catch(() => {});
  });
}

/**
 * Periodically keep the notification progress bar aligned with YouTube's real playback time
 * (e.g. after buffering) and upgrade fallback duration once YouTube reports the true length.
 */
export function syncNotificationProgress(
  t: T | undefined,
  cur: number,
  dur: number,
  playing: boolean,
  onReloaded?: () => void
): void {
  if (!t || !companionReady || loadedTrackId !== t.id) return;

  // If the song had no duration metadata before playback, rebuild once with YouTube's exact length
  if (loadedUsedFallback && dur > 5 && Math.abs(Math.round(dur) - loadedDurationSec) >= 3) {
    syncNotificationTrack(t, playing, cur, dur)
      .then(() => onReloaded?.())
      .catch(() => {});
    return;
  }

  const now = Date.now();
  if (now - lastDriftCheckAt < 5000) return;
  lastDriftCheckAt = now;

  TrackPlayer.getProgress()
    .then((p) => {
      if (loadedTrackId !== t.id) return;
      if (Math.abs((p?.position || 0) - cur) >= 2.5) {
        const clamped = Math.max(0, loadedDurationSec > 1 ? Math.min(cur, loadedDurationSec - 1) : cur);
        TrackPlayer.seekTo(clamped).catch(() => {});
      }
    })
    .catch(() => {});
}

/** Tear down the companion notification when playback is stopped completely. */
export function clearNotification(): Promise<void> {
  return serialize(async () => {
    loadedTrackId = null;
    loadedDurationSec = 0;
    loadedUsedFallback = false;
    if (!companionReady) return;
    await TrackPlayer.reset().catch(() => {});
  });
}
