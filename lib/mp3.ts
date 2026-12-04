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
        type: 3 as any, // CoverFront (0x03)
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

export async function fetchTrackMp3Blob(
  track: T,
  bitrate: Bitrate,
  embedTags: boolean,
  onProgress: (pct: number, stage: 'fetching' | 'encoding') => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; filename: string; mode: 'worker' | 'fallback' }> {
  onProgress(2, 'fetching');
  const url = `/api/download/mp3?id=${encodeURIComponent(track.id)}&q=${bitrate}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`;
  const coverPromise = embedTags ? fetchCoverBytes(track.id, signal) : Promise.resolve(null);

  const res = await fetch(url, { signal });
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || 'Download failed');
  }

  const audioFormat = res.headers.get('X-Audio-Format') || 'raw';
  const mode = (res.headers.get('X-Download-Mode') === 'worker' ? 'worker' : 'fallback') as 'worker' | 'fallback';
  const total = Number(res.headers.get('content-length')) || estimateBytes(track.duration, bitrate);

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
        const rawPct = Math.min(99, Math.round((received / Math.max(total, received, 1)) * 100));
        const mapped = audioFormat === 'mp3' ? rawPct : Math.round(rawPct * 0.55);
        onProgress(Math.max(4, mapped), 'fetching');
      }
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    chunks.push(buf);
    received = buf.byteLength;
  }

  if (received < 4096) {
    throw new Error('Audio stream was empty or incomplete. Please try again.');
  }

  const rawArray = new Uint8Array(received);
  let pos = 0;
  for (const c of chunks) {
    rawArray.set(c, pos);
    pos += c.byteLength;
  }

  let mp3Bytes: ArrayBuffer;
  if (audioFormat === 'mp3') {
    const isId3 = rawArray[0] === 0x49 && rawArray[1] === 0x44 && rawArray[2] === 0x33;
    const isSync = rawArray[0] === 0xff && (rawArray[1] & 0xe0) === 0xe0;
    if (!isId3 && !isSync) {
      throw new Error('Server returned invalid MP3 data. Please retry.');
    }
    mp3Bytes = rawArray.buffer;
    onProgress(98, 'fetching');
  } else {
    onProgress(58, 'encoding');
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(rawArray.buffer.slice(0));
      const encoded = await encodeAudioBufferToMp3(
        decoded,
        bitrate,
        (encPct) => onProgress(58 + Math.round(encPct * 0.4), 'encoding'),
        signal,
      );
      mp3Bytes = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
    } finally {
      try { await ctx.close(); } catch {}
    }
  }

  if (mp3Bytes.byteLength < 4096) {
    throw new Error('Encoded MP3 audio was empty. Please try another song.');
  }

  const coverBytes = await coverPromise;
  const hasId3 =
    mp3Bytes.byteLength >= 3 &&
    new Uint8Array(mp3Bytes, 0, 3)[0] === 0x49 &&
    new Uint8Array(mp3Bytes, 0, 3)[1] === 0x44 &&
    new Uint8Array(mp3Bytes, 0, 3)[2] === 0x33;

  const blob = embedTags && !hasId3 ? attachId3Tags(mp3Bytes, track, coverBytes) : new Blob([mp3Bytes], { type: 'audio/mpeg' });
  onProgress(100, audioFormat === 'mp3' ? 'fetching' : 'encoding');
  return { blob, filename: `${safeFileName(track)}.mp3`, mode };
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

export function triggerBrowserSave(blob: Blob, filename: string): void {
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
}
