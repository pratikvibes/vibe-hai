import * as FileSystem from 'expo-file-system';
import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  RepeatMode,
  State,
} from 'react-native-track-player';
import type { T } from '@/api/types';

/**
 * Silent Android foreground-service companion for Engine A (YouTube WebView).
 *
 * Keeps an Android media notification + lock-screen / headset controls alive via
 * react-native-track-player while the actual music plays inside the YouTube WebView.
 *
 * Key audio-focus rules:
 *  - autoHandleInterruptions is FALSE so WebView taking audio focus never pauses the companion.
 *  - The silent local WAV is added ONCE and looped at volume 0.
 *  - Track switches update metadata in-place (updateMetadataForTrack) without resetting ExoPlayer,
 *    so ExoPlayer never steals audio focus away from the YouTube WebView mid-song.
 */

const SILENT_FILENAME = 'vh-silent-companion-v1.wav';
const SILENT_TRACK_ID = 'vh-silent-companion';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const tri = (a << 16) | (b << 8) | c;
    out +=
      B64[(tri >> 18) & 63] +
      B64[(tri >> 12) & 63] +
      (i + 1 < len ? B64[(tri >> 6) & 63] : '=') +
      (i + 2 < len ? B64[tri & 63] : '=');
  }
  return out;
}

/** Build a valid 4-second 8 kHz 16-bit mono PCM WAV filled with digital silence (0x00). */
function buildSilentWavBase64(): string {
  const sampleRate = 8000;
  const channels = 1;
  const bitsPerSample = 16;
  const seconds = 4;
  const dataSize = sampleRate * channels * (bitsPerSample / 8) * seconds; // 64000 bytes
  const buf = new Uint8Array(44 + dataSize);
  const view = new DataView(buf.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[offset + i] = s.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * (bitsPerSample / 8), true); // ByteRate
  view.setUint16(32, channels * (bitsPerSample / 8), true); // BlockAlign
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  // Remaining bytes default to 0x00 (pure 16-bit signed silence)

  return bytesToBase64(buf);
}

let silentUriPromise: Promise<string | null> | null = null;

async function ensureSilentWavUri(): Promise<string | null> {
  if (silentUriPromise) return silentUriPromise;
  silentUriPromise = (async () => {
    try {
      const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!dir) return null;
      const uri = `${dir}${SILENT_FILENAME}`;
      const info = await FileSystem.getInfoAsync(uri);
      if (info.exists && (info.size ?? 0) >= 64044) return uri;
      await FileSystem.writeAsStringAsync(uri, buildSilentWavBase64(), {
        encoding: FileSystem.EncodingType.Base64,
      });
      return uri;
    } catch {
      silentUriPromise = null;
      return null;
    }
  })();
  return silentUriPromise;
}

let companionReady = false;
let setupPromise: Promise<boolean> | null = null;
let queuedSilent = false;
let lastMetaKey = '';
let opChain: Promise<void> = Promise.resolve();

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
  if (!queuedSilent) return;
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
 * Show or update the Android media notification with the current song's metadata
 * and keep the foreground service synced to the active playing state.
 */
export function syncNotificationTrack(t: T, playing: boolean): Promise<void> {
  return serialize(async () => {
    const ok = await setupCompanion();
    if (!ok) return;

    const meta = {
      title: t.title || 'Vibe Hai',
      artist: t.artist || 'Vibe Hai',
      artwork: t.thumb || undefined,
      duration: t.duration && t.duration > 0 ? t.duration : undefined,
    };
    const metaKey = `${t.id}|${meta.title}|${meta.artist}|${meta.artwork || ''}`;

    if (!queuedSilent) {
      const uri = await ensureSilentWavUri();
      if (!uri) return;
      try {
        const q = await TrackPlayer.getQueue().catch(() => []);
        if (!q.length || q[0]?.id !== SILENT_TRACK_ID) {
          if (q.length) await TrackPlayer.reset().catch(() => {});
          await TrackPlayer.add({
            id: SILENT_TRACK_ID,
            url: uri,
            ...meta,
          });
        } else {
          await TrackPlayer.updateMetadataForTrack(0, meta);
        }
        await TrackPlayer.setRepeatMode(RepeatMode.Track);
        await TrackPlayer.setVolume(0);
        queuedSilent = true;
        lastMetaKey = metaKey;
      } catch {
        return;
      }
    } else if (metaKey !== lastMetaKey) {
      try {
        await TrackPlayer.updateMetadataForTrack(0, meta);
        if (typeof (TrackPlayer as any).updateNowPlayingMetadata === 'function') {
          await (TrackPlayer as any).updateNowPlayingMetadata(meta).catch(() => {});
        }
        lastMetaKey = metaKey;
      } catch {
        // Fallback if the native queue was cleared externally by the OS
        queuedSilent = false;
        lastMetaKey = '';
      }
    }

    await applyPlayingState(playing);
  });
}

/** Update only the Play/Pause icon & foreground state on the media notification. */
export function syncNotificationPlaying(playing: boolean): Promise<void> {
  return serialize(async () => {
    if (!companionReady || !queuedSilent) return;
    await applyPlayingState(playing);
  });
}

/** Tear down the companion notification when playback is fully stopped. */
export function clearNotification(): Promise<void> {
  return serialize(async () => {
    queuedSilent = false;
    lastMetaKey = '';
    if (!companionReady) return;
    await TrackPlayer.reset().catch(() => {});
  });
}
