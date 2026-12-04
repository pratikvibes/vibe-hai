import { Mp3Encoder } from '@breezystack/lamejs';
import { ID3Writer } from 'browser-id3-writer';
import JSZip from 'jszip';
import type { T } from './types';
import { BackgroundPlayer, isNative } from './native';

export type Bitrate = 128 | 192 | 320;

export const BITRATES: { kbps: Bitrate; label: string; desc: string; tag?: string }[] = [
  { kbps: 128, label: '128 kbps', desc: 'Standard MP3 · Smaller size' },
  { kbps: 192, label: '192 kbps', desc: 'High quality MP3 · Balanced', tag: 'Recommended' },
  { kbps: 320, label: '320 kbps', desc: 'Studio MP3 · Best clarity' },
];

export class DownloadError extends Error {
  code: string;
  canFallback: boolean;
  retryAfter?: number;
  detail?: string;

  constructor(
    message: string,
    opts: { code?: string; canFallback?: boolean; retryAfter?: number; detail?: string } = {},
  ) {
    super(message);
    this.name = 'DownloadError';
    this.code = opts.code || 'unknown';
    this.canFallback = !!opts.canFallback;
    this.retryAfter = opts.retryAfter;
    this.detail = opts.detail;
  }
}

export function mapDownloadError(code?: string, serverMessage?: string): string {
  switch (code) {
    case 'bot_check':
      return 'YouTube asked for a bot check on the server.';
    case 'age_restricted':
      return 'This song is age-restricted on YouTube.';
    case 'unavailable':
      return 'This video is unavailable or private.';
    case 'rate_limited':
      return 'YouTube slowed down our server temporarily. Retrying shortly...';
    case 'busy':
      return 'Server is busy converting other songs. Please wait a moment.';
    case 'timeout':
      return 'Conversion took too long. Try again.';
    case 'no_exact_match':
      return 'No exact match was found on fallback sources.';
    case 'youtube_failed':
      return 'YouTube blocked this download.';
    case 'worker_unconfigured':
      return 'MP3 download server is not configured.';
    default:
      return serverMessage || 'YouTube blocked this download.';
  }
}

export function formatSourceName(source?: string | null): string {
  if (!source) return '';
  switch (source.toLowerCase()) {
    case 'jiosaavn':
      return 'JioSaavn';
    case 'audius':
      return 'Audius';
    case 'hearthis':
      return 'HearThis';
    case 'youtube':
      return 'YouTube';
    default:
      return source;
  }
}

export function estimateBytes(durationSecs: number, kbps: Bitrate): number {
  const secs = durationSecs > 0 ? durationSecs : 210; // default ~3:30 if duration unavailable
  return Math.round((secs * kbps * 1000) / 8);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return '1 KB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function safeFileName(track: Pick<T, 'id' | 'title' | 'artist'>): string {
  const base = track.artist ? `${track.artist} - ${track.title || track.id}` : track.title || track.id;
  return (
    base
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || track.id
  );
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

async function encodeAudioBufferToMp3(
  buffer: AudioBuffer,
  kbps: Bitrate,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const channels = Math.min(2, buffer.numberOfChannels || 1);
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(channels, sampleRate, kbps);

  const left = floatToInt16(buffer.getChannelData(0));
  const right = channels > 1 ? floatToInt16(buffer.getChannelData(1)) : undefined;

  const blockSize = 1152;
  const mp3Parts: Uint8Array[] = [];
  let totalLen = 0;
  let step = 0;

  for (let i = 0; i < left.length; i += blockSize) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const lChunk = left.subarray(i, i + blockSize);
    const rChunk = right ? right.subarray(i, i + blockSize) : undefined;
    const encoded = encoder.encodeBuffer(lChunk, rChunk);
    if (encoded.length > 0) {
      mp3Parts.push(encoded);
      totalLen += encoded.length;
    }
    if (++step % 45 === 0) {
      onProgress(Math.min(98, Math.round((i / left.length) * 100)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    mp3Parts.push(tail);
    totalLen += tail.length;
  }

  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of mp3Parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  onProgress(100);
  return merged;
}

async function fetchCoverBytes(id: string, signal: AbortSignal): Promise<ArrayBuffer | null> {
  try {
    const r = await fetch(`/api/download/cover?id=${encodeURIComponent(id)}`, { signal });
    if (!r.ok) return null;
    return await r.arrayBuffer();
  } catch {
    return null;
  }
}

function attachId3Tags(mp3Buffer: ArrayBuffer, track: T, coverBytes: ArrayBuffer | null): Blob {
  try {
    const writer = new ID3Writer(mp3Buffer);
    if (track.title) writer.setFrame('TIT2', track.title);
    if (track.artist) writer.setFrame('TPE1', [track.artist]);
    writer.setFrame('TALB', 'Vibe Hai');
    if (coverBytes && coverBytes.byteLength > 0) {
      writer.setFrame('APIC', {
        type: 3 as any,
        data: coverBytes,
        description: 'Cover',
      });
    }
    writer.addTag();
    return writer.getBlob();
  } catch {
    return new Blob([mp3Buffer], { type: 'audio/mpeg' });
  }
}

async function requestSignedUrl(
  track: T,
  bitrate: Bitrate,
  embedTags: boolean,
  fallback: boolean,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch('/api/download/ticket', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: track.id,
      q: bitrate,
      title: track.title || '',
      artist: track.artist || '',
      duration: track.duration || 0,
      tags: embedTags,
      fallback,
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const code = body?.code || (res.status === 401 ? 'unauthorized' : 'unknown');
    throw new DownloadError(mapDownloadError(code, body?.error || body?.message), {
      code,
      detail: body?.detail,
    });
  }

  const data = await res.json();
  if (!data?.url) {
    throw new DownloadError('Could not obtain download ticket.', { code: 'unknown' });
  }
  return data.url;
}

const TRANSIENT_CODES = new Set(['busy', 'rate_limited', 'timeout']);

export async function fetchTrackMp3Blob(
  track: T,
  bitrate: Bitrate,
  embedTags: boolean,
  onProgress: (pct: number, stage: 'resolving' | 'fetching' | 'encoding') => void,
  signal: AbortSignal,
  options?: { fallback?: boolean },
): Promise<{
  blob: Blob;
  filename: string;
  mode: 'worker' | 'fallback';
  matchedSource?: string;
  matchedTitle?: string;
}> {
  const useFallback = !!options?.fallback;
  onProgress(4, 'resolving');

  let res: Response | null = null;
  let lastErr: DownloadError | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const workerUrl = await requestSignedUrl(track, bitrate, embedTags, useFallback, signal);

    const resolveStart = Date.now();
    const resolveTimer = setInterval(() => {
      if (signal.aborted) return;
      const elapsed = Date.now() - resolveStart;
      const pct = Math.min(24, 4 + Math.round((1 - Math.exp(-elapsed / 6000)) * 20));
      onProgress(pct, 'resolving');
    }, 350);

    try {
      res = await fetch(workerUrl, { signal });
    } catch (err: any) {
      clearInterval(resolveTimer);
      if (err?.name === 'AbortError') throw err;
      const netErr = new DownloadError('Could not reach the download server. Try again.', {
        code: 'timeout',
        retryAfter: 3,
      });
      if (attempt === 0) {
        lastErr = netErr;
        await sleepAbortable(3000, signal);
        continue;
      }
      throw netErr;
    } finally {
      clearInterval(resolveTimer);
    }

    if (res.ok) break;

    const errBody = await res.json().catch(() => null);
    const code = errBody?.code || (res.status === 429 ? 'rate_limited' : res.status === 503 ? 'busy' : 'youtube_failed');
    const errObj = new DownloadError(mapDownloadError(code, errBody?.message || errBody?.error), {
      code,
      canFallback: !!errBody?.canFallback,
      retryAfter: Number(errBody?.retryAfter) || undefined,
      detail: errBody?.detail,
    });

    if (attempt === 0 && TRANSIENT_CODES.has(code)) {
      lastErr = errObj;
      const waitSec = Math.min(12, Math.max(2, errObj.retryAfter || (code === 'busy' ? 5 : 3)));
      onProgress(6, 'resolving');
      await sleepAbortable(waitSec * 1000, signal);
      continue;
    }
    throw errObj;
  }

  if (!res || !res.ok) {
    throw lastErr || new DownloadError('YouTube blocked this download.', { code: 'youtube_failed' });
  }

  const dlMode = (res.headers.get('X-Download-Mode') === 'worker' ? 'worker' : 'fallback') as 'worker' | 'fallback';
  const audioFormat = res.headers.get('X-Audio-Format') || (dlMode === 'worker' ? 'mp3' : 'raw');
  const matchedSource = res.headers.get('X-Source') || undefined;
  const matchedTitle = res.headers.get('X-Matched-Title') || undefined;
  const contentLen = Number(res.headers.get('content-length')) || 0;
  const estTotal = estimateBytes(track.duration, bitrate);

  onProgress(25, 'fetching');
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        const denom = contentLen > 0 ? contentLen : Math.max(estTotal, Math.round(received * 1.14), 1);
        const frac = Math.min(1, received / denom);
        const mapped = dlMode === 'worker' || audioFormat === 'mp3' ? 25 + Math.round(frac * 72) : 25 + Math.round(frac * 33);
        onProgress(Math.min(97, Math.max(26, mapped)), 'fetching');
      }
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    chunks.push(buf);
    received = buf.byteLength;
    onProgress(dlMode === 'worker' ? 97 : 58, 'fetching');
  }

  if (received < 4096) {
    throw new DownloadError('Audio stream was empty or incomplete. Please try again.', { code: 'unknown' });
  }

  const rawArray = new Uint8Array(received);
  let pos = 0;
  for (const c of chunks) {
    rawArray.set(c, pos);
    pos += c.byteLength;
  }

  // Worker already delivers single-pass MP3 with ID3v2.3 + square cover when tags=1
  if (dlMode === 'worker' || audioFormat === 'mp3') {
    const isId3 = rawArray[0] === 0x49 && rawArray[1] === 0x44 && rawArray[2] === 0x33;
    const isSync = rawArray[0] === 0xff && (rawArray[1] & 0xe0) === 0xe0;
    if (!isId3 && !isSync) {
      throw new DownloadError('Server returned invalid MP3 data. Please retry.', { code: 'unknown' });
    }
    onProgress(99, 'fetching');
    const blob = new Blob([rawArray], { type: 'audio/mpeg' });
    return {
      blob,
      filename: `${safeFileName(track)}.mp3`,
      mode: dlMode,
      matchedSource,
      matchedTitle,
    };
  }

  // Fallback path if a non-worker stream is ever encountered
  const coverPromise = embedTags ? fetchCoverBytes(track.id, signal) : Promise.resolve(null);
  onProgress(59, 'encoding');
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  let mp3Bytes: ArrayBuffer;
  try {
    const decoded = await ctx.decodeAudioData(rawArray.buffer.slice(0));
    onProgress(64, 'encoding');
    const encoded = await encodeAudioBufferToMp3(
      decoded,
      bitrate,
      (encPct) => onProgress(64 + Math.round(encPct * 0.34), 'encoding'),
      signal,
    );
    mp3Bytes = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
  } finally {
    try { await ctx.close(); } catch {}
  }

  const coverBytes = await coverPromise;
  const blob = embedTags ? attachId3Tags(mp3Bytes, track, coverBytes) : new Blob([mp3Bytes], { type: 'audio/mpeg' });
  onProgress(99, 'encoding');
  return { blob, filename: `${safeFileName(track)}.mp3`, mode: dlMode, matchedSource, matchedTitle };
}

export async function buildZipBlob(
  files: { name: string; blob: Blob }[],
  onProgress: (pct: number) => void,
): Promise<Blob> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const f of files) {
    const count = usedNames.get(f.name) || 0;
    usedNames.set(f.name, count + 1);
    const uniqueName = count === 0 ? f.name : f.name.replace(/\.mp3$/i, ` (${count + 1}).mp3`);
    zip.file(uniqueName, f.blob);
  }

  return zip.generateAsync({ type: 'blob', compression: 'STORE' }, (meta) => {
    onProgress(Math.round(meta.percent));
  });
}

function blobSliceToBase64(slice: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read audio chunk'));
    reader.readAsDataURL(slice);
  });
}

export async function triggerBrowserSave(
  blob: Blob,
  filename: string,
  onProgress?: (pct: number) => void,
): Promise<string | null> {
  if (isNative()) {
    const mimeType = filename.toLowerCase().endsWith('.zip') ? 'application/zip' : 'audio/mpeg';
    let saveId = '';
    try {
      onProgress?.(5);
      const started = await BackgroundPlayer.saveBegin({ filename, mimeType });
      saveId = started.id;
      const CHUNK = 256 * 1024;
      const total = Math.max(blob.size, 1);
      for (let offset = 0; offset < blob.size; offset += CHUNK) {
        const end = Math.min(offset + CHUNK, blob.size);
        const b64 = await blobSliceToBase64(blob.slice(offset, end));
        await BackgroundPlayer.saveChunk({ id: saveId, data: b64 });
        onProgress?.(Math.min(98, Math.max(10, Math.round((end / total) * 95))));
      }
      const fin = await BackgroundPlayer.saveEnd({ id: saveId });
      onProgress?.(100);
      return fin.path || `Downloads/Vibe Hai/${filename}`;
    } catch (err: any) {
      if (saveId) {
        await BackgroundPlayer.saveAbort({ id: saveId }).catch(() => {});
      }
      const msg = String(err?.message || err || '');
      if (err?.code === 'UNIMPLEMENTED' || /not implemented/i.test(msg)) {
        throw new Error('Rebuild your Android APK (run apply-android.mjs) to save MP3s directly to Downloads.');
      }
      throw new Error(msg || 'Could not save file on Android');
    }
  }

  onProgress?.(100);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 15000);
  return null;
}
