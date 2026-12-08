import { Mp3Encoder } from '@breezystack/lamejs';
import { ID3Writer } from 'browser-id3-writer';
import JSZip from 'jszip';
import type { T } from './types';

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
    case 'rate_limited':
      return 'Download server is busy right now. Retrying shortly...';
    case 'busy':
      return 'Server is busy converting other songs. Please wait a moment.';
    case 'timeout':
      return 'Conversion took too long. Try again.';
    case 'converter_failed':
      return 'Could not download MP3 from primary API or Render backup worker.';
    case 'worker_unconfigured':
      return 'MP3 download server is not configured.';
    default:
      return serverMessage || 'Could not download MP3 for this track.';
  }
}

export function formatSourceName(source?: string | null): string {
  if (!source) return '';
  if (source.startsWith('primary:')) {
    return source.slice('primary:'.length) || 'Vibe Download';
  }
  const low = source.toLowerCase();
  if (low.startsWith('converter:')) {
    const [, site, mode] = low.split(':');
    if (mode === 'playwright' || mode === 'remote-cdp' || mode === 'remote-api') {
      return `${site || 'Converter'} (Render)`;
    }
    return site || 'Converter';
  }
  return source;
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

function stripLeadingId3v2(mp3Buffer: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(mp3Buffer);
  if (bytes.length < 10) return mp3Buffer;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return mp3Buffer;
  const tagSize =
    ((bytes[6] & 0x7f) << 21) |
    ((bytes[7] & 0x7f) << 14) |
    ((bytes[8] & 0x7f) << 7) |
    (bytes[9] & 0x7f);
  const footer = (bytes[5] & 0x10) !== 0 ? 10 : 0;
  const start = 10 + tagSize + footer;
  if (start > 0 && start < bytes.length - 128) {
    return mp3Buffer.slice(start);
  }
  return mp3Buffer;
}

function attachId3Tags(mp3Buffer: ArrayBuffer, track: T, coverBytes: ArrayBuffer | null): Blob {
  try {
    const clean = stripLeadingId3v2(mp3Buffer);
    const writer = new ID3Writer(clean);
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

async function requestSignedTicket(
  track: T,
  bitrate: Bitrate,
  embedTags: boolean,
  fallback: boolean,
  signal: AbortSignal,
): Promise<{ url: string; fallbackUrl?: string | null; provider?: string }> {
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
  return {
    url: data.url,
    fallbackUrl: data.fallbackUrl || null,
    provider: data.provider,
  };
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

  const ticket = await requestSignedTicket(track, bitrate, embedTags, useFallback, signal);
  const candidates: { url: string; isPrimary: boolean }[] = [
    { url: ticket.url, isPrimary: ticket.provider !== 'secondary' },
  ];
  if (ticket.fallbackUrl && ticket.fallbackUrl !== ticket.url) {
    candidates.push({ url: ticket.fallbackUrl, isPrimary: false });
  }

  let res: Response | null = null;
  let usedPrimary = false;
  let lastErr: DownloadError | null = null;

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    const candidate = candidates[cIdx];
    const hasNextCandidate = cIdx + 1 < candidates.length;
    const maxAttempts = hasNextCandidate ? 1 : 2;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const resolveStart = Date.now();
      const resolveTimer = setInterval(() => {
        if (signal.aborted) return;
        const elapsed = Date.now() - resolveStart;
        const pct = Math.min(24, 4 + Math.round((1 - Math.exp(-elapsed / 6000)) * 20));
        onProgress(pct, 'resolving');
      }, 350);

      let fetched: Response | null = null;
      try {
        const reqUrl =
          attempt > 0 && !candidate.isPrimary
            ? (await requestSignedTicket(track, bitrate, embedTags, true, signal)).url
            : candidate.url;
        fetched = await fetch(reqUrl, { signal });
      } catch (err: any) {
        clearInterval(resolveTimer);
        if (err?.name === 'AbortError') throw err;
        lastErr = new DownloadError('Could not reach the download server. Try again.', {
          code: 'timeout',
          retryAfter: 3,
        });
        if (attempt + 1 < maxAttempts) {
          await sleepAbortable(3000, signal);
          continue;
        }
        break;
      } finally {
        clearInterval(resolveTimer);
      }

      const ct = (fetched.headers.get('content-type') || '').toLowerCase();
      const isJsonOrHtml = ct.includes('application/json') || ct.includes('text/html');

      if (fetched.ok && !isJsonOrHtml) {
        res = fetched;
        usedPrimary = candidate.isPrimary;
        break;
      }

      const errBody = await fetched.json().catch(() => null);
      const code =
        errBody?.code || (fetched.status === 429 ? 'rate_limited' : fetched.status === 503 ? 'busy' : 'converter_failed');
      const errObj = new DownloadError(mapDownloadError(code, errBody?.message || errBody?.error), {
        code,
        canFallback: !!errBody?.canFallback,
        retryAfter: Number(errBody?.retryAfter) || undefined,
        detail: errBody?.detail,
      });
      lastErr = errObj;

      if (attempt + 1 < maxAttempts && TRANSIENT_CODES.has(code)) {
        const waitSec = Math.min(12, Math.max(2, errObj.retryAfter || (code === 'busy' ? 5 : 3)));
        onProgress(6, 'resolving');
        await sleepAbortable(waitSec * 1000, signal);
        continue;
      }
      break;
    }

    if (res) break;
    // Automatically move to secondary Render worker if primary failed
    if (hasNextCandidate) onProgress(8, 'resolving');
  }

  if (!res || !res.ok) {
    throw lastErr || new DownloadError('Could not download MP3 from primary API or Render backup worker.', { code: 'converter_failed' });
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const primarySrc = res.headers.get('X-Download-Source');
  const isMp3Stream =
    usedPrimary ||
    res.headers.get('X-Download-Mode') === 'worker' ||
    res.headers.get('X-Audio-Format') === 'mp3' ||
    contentType.includes('audio/mpeg') ||
    !!primarySrc;
  const dlMode = (isMp3Stream ? 'worker' : 'fallback') as 'worker' | 'fallback';
  const audioFormat = res.headers.get('X-Audio-Format') || (isMp3Stream ? 'mp3' : 'raw');
  const matchedSource = primarySrc ? `primary:${primarySrc}` : res.headers.get('X-Source') || undefined;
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

  // Worker delivers single-pass MP3 with ID3v2.3 + square cover when tags=1;
  // Primary API or server proxy sets X-Needs-Tags: 1 (or primarySrc) so tags + cover are attached locally without re-encoding.
  if (dlMode === 'worker' || audioFormat === 'mp3') {
    const isId3 = rawArray[0] === 0x49 && rawArray[1] === 0x44 && rawArray[2] === 0x33;
    const isSync = rawArray[0] === 0xff && (rawArray[1] & 0xe0) === 0xe0;
    if (!isId3 && !isSync) {
      throw new DownloadError('Server returned invalid MP3 data. Please retry.', { code: 'unknown' });
    }
    const needsTags = (res.headers.get('X-Needs-Tags') === '1' || usedPrimary || !!primarySrc) && embedTags;
    let blob: Blob;
    if (needsTags) {
      onProgress(98, 'encoding');
      const coverBytes = await fetchCoverBytes(track.id, signal);
      blob = attachId3Tags(
        rawArray.buffer.slice(rawArray.byteOffset, rawArray.byteOffset + rawArray.byteLength) as ArrayBuffer,
        track,
        coverBytes,
      );
    } else {
      blob = new Blob([rawArray], { type: 'audio/mpeg' });
    }
    onProgress(99, 'fetching');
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

export async function triggerBrowserSave(
  blob: Blob,
  filename: string,
  onProgress?: (pct: number) => void,
): Promise<string | null> {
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
