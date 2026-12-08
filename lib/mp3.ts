import { Mp3Encoder } from '@breezystack/lamejs';
import { ID3Writer } from 'browser-id3-writer';
import JSZip from 'jszip';
import type { T } from './types';

export type Bitrate = 128 | 192 | 320;

export interface DlAttemptStep {
  service: string;
  status: 'trying' | 'failed' | 'worked';
  detail?: string;
}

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

function upsertStep(list: DlAttemptStep[], step: DlAttemptStep): DlAttemptStep[] {
  const key = step.service.toLowerCase();
  const idx = list.findIndex((s) => s.service.toLowerCase() === key);
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = { ...next[idx], ...step };
    return next;
  }
  return [...list, step];
}

function mergeRawAttempts(list: DlAttemptStep[], raw: any): DlAttemptStep[] {
  if (!Array.isArray(raw)) return list;
  let out = list;
  for (const a of raw) {
    if (!a?.service) continue;
    const st: DlAttemptStep['status'] =
      a.status === 'success' || a.status === 'worked' ? 'worked' : 'failed';
    out = upsertStep(out, {
      service: String(a.service),
      status: st,
      detail: a.detail ? String(a.detail) : undefined,
    });
  }
  return out;
}

async function requestSignedTicket(
  track: T,
  bitrate: Bitrate,
  embedTags: boolean,
  fallback: boolean,
  signal: AbortSignal,
): Promise<{
  url: string;
  prepareUrl?: string | null;
  primaryBase?: string | null;
  fallbackUrl?: string | null;
  provider?: string;
}> {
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
    prepareUrl: data.prepareUrl || null,
    primaryBase: data.primaryBase || null,
    fallbackUrl: data.fallbackUrl || null,
    provider: data.provider,
  };
}

async function preparePrimaryViaSse(
  prepareUrl: string,
  primaryBase: string,
  getSteps: () => DlAttemptStep[],
  setSteps: (next: DlAttemptStep[], label?: string) => void,
  onProgress: (pct: number, stage: 'resolving' | 'fetching' | 'encoding') => void,
  signal: AbortSignal,
): Promise<{ fileUrl: string | null; sourceService?: string; error?: string }> {
  const res = await fetch(prepareUrl, {
    headers: { Accept: 'text/event-stream' },
    signal,
  });
  if (!res.ok || !res.body) {
    return { fileUrl: null, error: `Primary API returned ${res.status}` };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let fileUrl: string | null = null;
  let sourceService = '';
  let failMsg = '';
  let tries = 0;

  const handleFrame = (rawFrame: string) => {
    let evName = '';
    const dataLines: string[] = [];
    for (const line of rawFrame.split(/\r?\n/)) {
      if (line.startsWith('event:')) evName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload: any = null;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    if (evName === 'trying') {
      tries += 1;
      const svc = String(payload?.service || 'Source');
      const msg = payload?.message ? String(payload.message) : `Trying ${svc}...`;
      setSteps(upsertStep(getSteps(), { service: svc, status: 'trying', detail: msg }), `Trying ${svc}...`);
      onProgress(Math.min(19, 5 + tries * 2), 'resolving');
    } else if (evName === 'attempt') {
      const svc = String(payload?.service || 'Source');
      const ok = payload?.status === 'success';
      setSteps(
        upsertStep(getSteps(), {
          service: svc,
          status: ok ? 'worked' : 'failed',
          detail: payload?.detail ? String(payload.detail) : undefined,
        }),
        ok ? `${svc} worked` : `${svc} failed`,
      );
    } else if (evName === 'packaging') {
      const svc = String(payload?.service || 'Source');
      setSteps(
        upsertStep(getSteps(), {
          service: svc,
          status: 'worked',
          detail: 'Encoding MP3...',
        }),
        `Encoding from ${svc}...`,
      );
      onProgress(22, 'resolving');
    } else if (evName === 'ready') {
      let next = mergeRawAttempts(getSteps(), payload?.attempts);
      sourceService = String(payload?.sourceService || '');
      if (sourceService) {
        next = upsertStep(next, { service: sourceService, status: 'worked' });
      }
      setSteps(next, sourceService ? `${sourceService} worked` : 'Ready');
      if (payload?.downloadUrl) {
        fileUrl = new URL(String(payload.downloadUrl), `${primaryBase.replace(/\/+$/, '')}/`).toString();
      }
      onProgress(24, 'resolving');
    } else if (evName === 'failed') {
      let next = mergeRawAttempts(getSteps(), payload?.attempts);
      next = next.map((s) => (s.status === 'trying' ? { ...s, status: 'failed' } : s));
      failMsg = String(payload?.error || 'Primary sources failed');
      setSteps(next, 'Primary sources failed');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx = buf.indexOf('\n\n');
    while (idx !== -1) {
      const frame = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      handleFrame(frame);
      idx = buf.indexOf('\n\n');
    }
  }
  if (buf.trim()) handleFrame(buf);

  return { fileUrl, sourceService: sourceService || undefined, error: failMsg || undefined };
}

const TRANSIENT_CODES = new Set(['busy', 'rate_limited', 'timeout']);

export async function fetchTrackMp3Blob(
  track: T,
  bitrate: Bitrate,
  embedTags: boolean,
  onProgress: (pct: number, stage: 'resolving' | 'fetching' | 'encoding') => void,
  signal: AbortSignal,
  options?: {
    fallback?: boolean;
    onTrace?: (steps: DlAttemptStep[], activeStage?: string) => void;
  },
): Promise<{
  blob: Blob;
  filename: string;
  mode: 'worker' | 'fallback';
  matchedSource?: string;
  matchedTitle?: string;
  attempts?: DlAttemptStep[];
}> {
  const useFallback = !!options?.fallback;
  let steps: DlAttemptStep[] = [];
  const emitSteps = (next: DlAttemptStep[], activeStage?: string) => {
    steps = next;
    options?.onTrace?.(steps, activeStage);
  };

  onProgress(4, 'resolving');

  const ticket = await requestSignedTicket(track, bitrate, embedTags, useFallback, signal);

  let res: Response | null = null;
  let usedPrimary = false;
  let sseSourceService: string | undefined;
  let lastErr: DownloadError | null = null;

  // Phase 1 (Primary): Live SSE /api/v1/prepare -> /api/v1/file/{token}
  if (!useFallback && ticket.prepareUrl && ticket.primaryBase) {
    try {
      const prep = await preparePrimaryViaSse(
        ticket.prepareUrl,
        ticket.primaryBase,
        () => steps,
        emitSteps,
        onProgress,
        signal,
      );
      if (prep.fileUrl) {
        const fetched = await fetch(prep.fileUrl, { signal });
        const ct = (fetched.headers.get('content-type') || '').toLowerCase();
        if (fetched.ok && !ct.includes('application/json') && !ct.includes('text/html')) {
          res = fetched;
          usedPrimary = true;
          sseSourceService = prep.sourceService;
        } else {
          const svc = prep.sourceService || 'Primary API';
          emitSteps(upsertStep(steps, { service: svc, status: 'failed', detail: 'File fetch failed' }));
        }
      } else if (!steps.length) {
        emitSteps(upsertStep(steps, { service: 'Primary API', status: 'failed', detail: prep.error }));
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      const marked = steps.length
        ? steps.map((s) => (s.status === 'trying' ? { ...s, status: 'failed' as const } : s))
        : [{ service: 'Primary API', status: 'failed' as const, detail: 'Connection error' }];
      emitSteps(marked, 'Primary failed, switching to Render...');
    }
  }

  // Phase 2 (Secondary): Render worker / server fallback
  const secondaryUrl = useFallback ? ticket.url : ticket.fallbackUrl;
  if (!res && secondaryUrl) {
    emitSteps(
      upsertStep(steps, { service: 'Render Worker', status: 'trying', detail: 'Backup worker' }),
      'Trying Render Worker...',
    );

    for (let attempt = 0; attempt < 2; attempt++) {
      const resolveStart = Date.now();
      const resolveTimer = setInterval(() => {
        if (signal.aborted) return;
        const elapsed = Date.now() - resolveStart;
        const pct = Math.min(24, 8 + Math.round((1 - Math.exp(-elapsed / 6000)) * 16));
        onProgress(pct, 'resolving');
      }, 350);

      let fetched: Response | null = null;
      try {
        const reqUrl =
          attempt > 0
            ? (await requestSignedTicket(track, bitrate, embedTags, true, signal)).url
            : secondaryUrl;
        fetched = await fetch(reqUrl, { signal });
      } catch (err: any) {
        clearInterval(resolveTimer);
        if (err?.name === 'AbortError') throw err;
        lastErr = new DownloadError('Could not reach Render backup worker. Try again.', {
          code: 'timeout',
          retryAfter: 3,
        });
        if (attempt === 0) {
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
        usedPrimary = false;
        const src = formatSourceName(fetched.headers.get('X-Source')) || undefined;
        emitSteps(
          upsertStep(steps, {
            service: 'Render Worker',
            status: 'worked',
            detail: src,
          }),
          'Render Worker worked',
        );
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

      if (attempt === 0 && TRANSIENT_CODES.has(code)) {
        const waitSec = Math.min(12, Math.max(2, errObj.retryAfter || (code === 'busy' ? 5 : 3)));
        onProgress(8, 'resolving');
        await sleepAbortable(waitSec * 1000, signal);
        continue;
      }
      break;
    }

    if (!res) {
      emitSteps(
        upsertStep(steps, {
          service: 'Render Worker',
          status: 'failed',
          detail: lastErr?.message,
        }),
        'All sources failed',
      );
    }
  }

  if (!res || !res.ok) {
    throw lastErr || new DownloadError('Could not download MP3 from primary API or Render backup worker.', { code: 'converter_failed' });
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const primarySrc = sseSourceService || res.headers.get('X-Download-Source');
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
      attempts: steps,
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
  return { blob, filename: `${safeFileName(track)}.mp3`, mode: dlMode, matchedSource, matchedTitle, attempts: steps };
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
