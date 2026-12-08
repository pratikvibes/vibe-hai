import { create } from 'zustand';
import * as FileSystem from 'expo-file-system';
import { getApiBase, getToken } from '@/api/client';
import { endpoints } from '@/api/endpoints';
import type { T } from '@/api/types';
import { sanitizeFilename, saveToPublicDownloads } from '@/native/saver';
import { useAppStore } from './appStore';

export type DlQuality = '128' | '192' | '320';
export type DlStatus = 'queued' | 'fetching' | 'saving' | 'paused' | 'done' | 'error';

export type DlAttemptStep = {
  service: string;
  status: 'trying' | 'failed' | 'worked';
  detail?: string;
};

export type DlTask = {
  id: string;
  track: T;
  quality: DlQuality;
  status: DlStatus;
  progress: number; // 0..100
  stageText?: string;
  attempts?: DlAttemptStep[];
  error?: string;
  errorCode?: string;
  canFallback?: boolean;
  matchedSource?: string;
  matchedTitle?: string;
  savedPath?: string;
  fallbackUsed?: boolean;
  resumable?: FileSystem.DownloadResumable;
  localUri?: string;
};

type DownloadsState = {
  tasks: DlTask[];
  quality: DlQuality;
  setQuality: (q: DlQuality) => void;
  enqueueSong: (track: T, quality?: DlQuality, allowFallback?: boolean) => void;
  enqueuePlaylist: (name: string, tracks: T[], quality?: DlQuality) => void;
  pauseTask: (id: string) => Promise<void>;
  resumeTask: (id: string) => Promise<void>;
  retryTask: (id: string, allowFallback?: boolean) => void;
  cancelTask: (id: string) => Promise<void>;
  clearFinished: () => void;
};

const MAX_CONCURRENT = 2;
const activeDownloads = new Set<string>();
const activeAborts = new Map<string, () => void>();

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

function preparePrimaryViaXhrSse(
  prepareUrl: string,
  primaryBase: string,
  onEvent: (evName: string, payload: any) => void,
  registerAbort: (abortFn: () => void) => void,
): Promise<{ fileUrl: string | null; sourceService?: string; error?: string; aborted?: boolean }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let lastPos = 0;
    let buf = '';
    let settled = false;
    let fileUrl: string | null = null;
    let sourceService = '';
    let failMsg = '';
    let wasAborted = false;

    const finish = (out: { fileUrl: string | null; sourceService?: string; error?: string; aborted?: boolean }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(out);
    };

    const parseChunk = (chunk: string) => {
      buf += chunk;
      let idx = buf.indexOf('\n\n');
      while (idx !== -1) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        let evName = '';
        const dataLines: string[] = [];
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('event:')) evName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length) {
          try {
            const payload = JSON.parse(dataLines.join('\n'));
            onEvent(evName, payload);
            if (evName === 'ready') {
              sourceService = String(payload?.sourceService || '');
              if (payload?.downloadUrl) {
                const base = primaryBase.replace(/\/+$/, '');
                const path = String(payload.downloadUrl).startsWith('/')
                  ? String(payload.downloadUrl)
                  : `/${payload.downloadUrl}`;
                fileUrl = String(payload.downloadUrl).startsWith('http')
                  ? String(payload.downloadUrl)
                  : `${base}${path}`;
              }
            } else if (evName === 'failed') {
              failMsg = String(payload?.error || 'Primary sources failed');
            }
          } catch {}
        }
        idx = buf.indexOf('\n\n');
      }
    };

    const timeout = setTimeout(() => {
      try { xhr.abort(); } catch {}
      finish({ fileUrl: null, error: 'Primary API timed out' });
    }, 35_000);

    registerAbort(() => {
      wasAborted = true;
      try { xhr.abort(); } catch {}
      finish({ fileUrl: null, aborted: true });
    });

    xhr.open('GET', prepareUrl, true);
    xhr.setRequestHeader('Accept', 'text/event-stream');

    xhr.onprogress = () => {
      const txt = xhr.responseText || '';
      if (txt.length > lastPos) {
        const delta = txt.slice(lastPos);
        lastPos = txt.length;
        parseChunk(delta);
      }
    };

    xhr.onload = () => {
      const txt = xhr.responseText || '';
      if (txt.length > lastPos) {
        parseChunk(txt.slice(lastPos));
      }
      if (buf.trim()) parseChunk('\n\n');
      finish({
        fileUrl,
        sourceService: sourceService || undefined,
        error: failMsg || (xhr.status >= 400 ? `Primary API returned ${xhr.status}` : undefined),
      });
    };

    xhr.onerror = () => {
      finish({ fileUrl: null, error: 'Could not reach primary API', aborted: wasAborted });
    };

    xhr.onabort = () => {
      finish({ fileUrl: null, aborted: wasAborted, error: 'Aborted' });
    };

    try {
      xhr.send();
    } catch {
      finish({ fileUrl: null, error: 'Could not start primary API request' });
    }
  });
}

function mapDownloadError(code?: string, fallbackMsg?: string): string {
  switch (code) {
    case 'busy':
    case 'rate_limited':
      return 'Server is busy right now. Try again shortly.';
    case 'timeout':
      return 'Timed out while preparing the MP3.';
    case 'converter_failed':
      return 'Could not download MP3 from primary or backup server.';
    case 'worker_unconfigured':
      return 'Download server is not configured.';
    default:
      return fallbackMsg || 'Download failed. Try again.';
  }
}

export function formatSourceName(src?: string): string {
  if (!src) return 'Vibe Download';
  if (src.startsWith('primary:')) {
    return src.slice('primary:'.length) || 'Vibe Download';
  }
  if (src.startsWith('converter:')) {
    const [, site, mode] = src.split(':');
    return mode && mode !== 'http' ? `${site || 'Converter'} (Render)` : site || 'Converter';
  }
  return src;
}

export const useDownloadsStore = create<DownloadsState>((set, get) => {
  const updateTask = (id: string, patch: Partial<DlTask>) => {
    set((s) => ({
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const pump = () => {
    const { tasks } = get();
    while (activeDownloads.size < MAX_CONCURRENT) {
      const next = tasks.find((t) => t.status === 'queued' && !activeDownloads.has(t.id));
      if (!next) break;
      activeDownloads.add(next.id);
      runTask(next.id).finally(() => {
        activeDownloads.delete(next.id);
        activeAborts.delete(next.id);
        pump();
      });
    }
  };

  const runTask = async (id: string) => {
    const task = get().tasks.find((t) => t.id === id);
    if (!task || task.status !== 'queued') return;

    const { track, quality, fallbackUsed } = task;
    let steps: DlAttemptStep[] = [];
    const emitSteps = (next: DlAttemptStep[], stageText?: string, progress?: number) => {
      steps = next;
      updateTask(id, {
        attempts: steps,
        ...(stageText !== undefined ? { stageText } : {}),
        ...(progress !== undefined ? { progress } : {}),
      });
    };

    updateTask(id, {
      status: 'fetching',
      progress: 4,
      stageText: 'Finding audio...',
      attempts: [],
      error: undefined,
      errorCode: undefined,
      canFallback: false,
    });

    const ticket = await endpoints.downloadTicket({
      id: track.id,
      q: quality,
      title: track.title,
      artist: track.artist,
      duration: Math.round(track.duration || 0),
      tags: true,
      fallback: !!fallbackUsed,
    });

    if (!ticket.ok || !ticket.url) {
      updateTask(id, {
        status: 'error',
        progress: 0,
        stageText: undefined,
        errorCode: ticket.code,
        error: mapDownloadError(ticket.code, ticket.error),
      });
      return;
    }

    const baseName = sanitizeFilename(`${track.title}${track.artist ? ' - ' + track.artist : ''}`);
    const filename = `${baseName}.mp3`;
    const apiBase = await getApiBase();
    const tok = await getToken();

    // Candidate URLs to download binary MP3 from
    const candidates: { url: string; isPrimary: boolean; sourceHint?: string }[] = [];

    // Phase 1 (Primary): Stream live SSE /api/v1/prepare -> get ready /api/v1/file/{token}
    if (!fallbackUsed && ticket.prepareUrl && ticket.primaryBase) {
      let tries = 0;
      const prep = await preparePrimaryViaXhrSse(
        ticket.prepareUrl,
        ticket.primaryBase,
        (evName, payload) => {
          if (evName === 'trying') {
            tries += 1;
            const svc = String(payload?.service || 'Source');
            emitSteps(
              upsertStep(steps, { service: svc, status: 'trying', detail: payload?.message }),
              `Trying ${svc}...`,
              Math.min(19, 5 + tries * 2),
            );
          } else if (evName === 'attempt') {
            const svc = String(payload?.service || 'Source');
            const ok = payload?.status === 'success';
            emitSteps(
              upsertStep(steps, {
                service: svc,
                status: ok ? 'worked' : 'failed',
                detail: payload?.detail,
              }),
              ok ? `${svc} worked` : `${svc} failed`,
            );
          } else if (evName === 'packaging') {
            const svc = String(payload?.service || 'Source');
            emitSteps(
              upsertStep(steps, { service: svc, status: 'worked', detail: 'Encoding MP3...' }),
              `Encoding from ${svc}...`,
              22,
            );
          } else if (evName === 'ready') {
            let next = mergeRawAttempts(steps, payload?.attempts);
            const svc = String(payload?.sourceService || '');
            if (svc) next = upsertStep(next, { service: svc, status: 'worked' });
            emitSteps(next, svc ? `${svc} worked · Downloading...` : 'Downloading...', 25);
          } else if (evName === 'failed') {
            let next = mergeRawAttempts(steps, payload?.attempts);
            next = next.map((s) => (s.status === 'trying' ? { ...s, status: 'failed' } : s));
            emitSteps(next, 'Primary failed · Trying Render Worker...');
          }
        },
        (abortFn) => activeAborts.set(id, abortFn),
      );
      activeAborts.delete(id);

      if (prep.aborted || !get().tasks.some((t) => t.id === id)) {
        return;
      }

      if (prep.fileUrl) {
        candidates.push({ url: prep.fileUrl, isPrimary: true, sourceHint: prep.sourceService });
      } else if (!steps.length) {
        emitSteps(
          upsertStep(steps, { service: 'Primary API', status: 'failed', detail: prep.error }),
          'Primary failed · Trying Render Worker...',
        );
      }
    } else if (!fallbackUsed && ticket.url) {
      candidates.push({ url: ticket.url, isPrimary: true });
    }

    // Phase 2 (Secondary): Render worker / server fallback
    const secondaryUrl = fallbackUsed ? ticket.url : ticket.fallbackUrl;
    if (secondaryUrl && !candidates.some((c) => c.url === secondaryUrl)) {
      candidates.push({ url: secondaryUrl, isPrimary: false });
    }

    let lastCode = '';
    let lastMsg = 'Download failed. Try again.';
    let lastCanFallback = false;

    for (let idx = 0; idx < candidates.length; idx++) {
      const candidate = candidates[idx];
      const hasNextCandidate = idx + 1 < candidates.length;
      const rawTarget = candidate.url;
      const targetUrl = rawTarget.startsWith('/') ? `${apiBase}${rawTarget}` : rawTarget;
      const localUri = `${FileSystem.cacheDirectory}dl_${track.id}_${Date.now()}_${idx}.mp3`;

      if (!candidate.isPrimary) {
        emitSteps(
          upsertStep(steps, { service: 'Render Worker', status: 'trying', detail: 'Backup worker' }),
          'Trying Render Worker...',
          12,
        );
      }

      const dlHeaders: Record<string, string> = {};
      if (targetUrl.startsWith(apiBase) && tok) {
        dlHeaders.Authorization = `Bearer ${tok}`;
      }

      const downloadResumable = FileSystem.createDownloadResumable(
        targetUrl,
        localUri,
        { headers: dlHeaders },
        (prog) => {
          if (prog.totalBytesExpectedToWrite > 0) {
            const pct = Math.min(
              96,
              Math.max(25, 25 + Math.round((prog.totalBytesWritten / prog.totalBytesExpectedToWrite) * 71)),
            );
            updateTask(id, { progress: pct, stageText: `Downloading · ${pct}%` });
          }
        }
      );

      updateTask(id, { resumable: downloadResumable, localUri });

      try {
        const res = await downloadResumable.downloadAsync();
        if (!res) {
          // Paused or cancelled by user
          return;
        }

        const hdrs = res.headers || {};
        const ct = String(hdrs['content-type'] || hdrs['Content-Type'] || '').toLowerCase();
        const isJsonError = ct.includes('application/json') || ct.includes('text/html');

        if (res.status >= 400 || isJsonError) {
          let code = '';
          let msg = `Download failed (${res.status})`;
          let canFallback = false;
          try {
            const rawErr = await FileSystem.readAsStringAsync(res.uri);
            const parsed = JSON.parse(rawErr);
            if (parsed?.code) code = String(parsed.code);
            if (parsed?.error || parsed?.message) msg = String(parsed.error || parsed.message);
            canFallback = !!parsed?.canFallback;
          } catch {}
          await FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});

          lastCode = code;
          lastMsg = msg;
          lastCanFallback = canFallback;

          if (candidate.isPrimary) {
            const svc = candidate.sourceHint || 'Primary API';
            emitSteps(upsertStep(steps, { service: svc, status: 'failed', detail: msg }));
          } else {
            emitSteps(upsertStep(steps, { service: 'Render Worker', status: 'failed', detail: msg }));
          }

          if (hasNextCandidate) continue;

          if ((code === 'busy' || code === 'rate_limited' || code === 'timeout') && !task.errorCode) {
            await new Promise((r) => setTimeout(r, 2500));
            updateTask(id, { status: 'queued', errorCode: code });
            return;
          }

          updateTask(id, {
            status: 'error',
            progress: 0,
            stageText: undefined,
            errorCode: code,
            canFallback,
            error: mapDownloadError(code, msg),
            resumable: undefined,
            localUri: undefined,
          });
          return;
        }

        const info = await FileSystem.getInfoAsync(res.uri).catch(() => null);
        const fileSize = info && 'size' in info && typeof info.size === 'number' ? info.size : 0;
        if (fileSize < 4096) {
          await FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});
          lastCode = 'unknown';
          lastMsg = 'Downloaded file was empty or incomplete.';
          if (!candidate.isPrimary) {
            emitSteps(upsertStep(steps, { service: 'Render Worker', status: 'failed', detail: lastMsg }));
          }
          if (hasNextCandidate) continue;
          updateTask(id, {
            status: 'error',
            progress: 0,
            stageText: undefined,
            errorCode: lastCode,
            error: lastMsg,
            resumable: undefined,
            localUri: undefined,
          });
          return;
        }

        const primarySource = candidate.sourceHint || hdrs['x-download-source'] || hdrs['X-Download-Source'];
        const rawSource = primarySource ? `primary:${primarySource}` : hdrs['x-source'] || hdrs['X-Source'];
        const matchedSource = rawSource || undefined;
        const rawMatchedTitle = hdrs['x-matched-title'] || hdrs['X-Matched-Title'];
        let matchedTitle: string | undefined;
        if (matchedSource && rawMatchedTitle) {
          try {
            matchedTitle = decodeURIComponent(rawMatchedTitle);
          } catch {
            matchedTitle = rawMatchedTitle;
          }
        }

        if (!candidate.isPrimary) {
          emitSteps(
            upsertStep(steps, {
              service: 'Render Worker',
              status: 'worked',
              detail: formatSourceName(matchedSource),
            }),
          );
        }

        updateTask(id, {
          status: 'saving',
          progress: 98,
          stageText: 'Saving to Downloads/Vibe Hai...',
          matchedSource,
          matchedTitle,
        });

        const savedPath = await saveToPublicDownloads(res.uri, filename, 'audio/mpeg');

        updateTask(id, {
          status: 'done',
          progress: 100,
          stageText: undefined,
          savedPath,
          resumable: undefined,
          localUri: undefined,
        });
        useAppStore.getState().say(`Saved ${track.title}`);
        return;
      } catch (e: any) {
        const current = get().tasks.find((t) => t.id === id);
        if (current?.status === 'paused' || !current) return;
        await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => {});
        lastCode = 'timeout';
        lastMsg = e?.message || 'Download interrupted';
        if (!candidate.isPrimary) {
          emitSteps(upsertStep(steps, { service: 'Render Worker', status: 'failed', detail: lastMsg }));
        }
        if (hasNextCandidate) continue;
      }
    }

    updateTask(id, {
      status: 'error',
      progress: 0,
      stageText: undefined,
      errorCode: lastCode,
      canFallback: lastCanFallback,
      error: mapDownloadError(lastCode, lastMsg),
      resumable: undefined,
      localUri: undefined,
    });
  };

  return {
    tasks: [],
    quality: '192',

    setQuality: (quality) => set({ quality }),

    enqueueSong: (track, qualityArg, allowFallback = false) => {
      const q = qualityArg || get().quality;
      const existing = get().tasks.find((t) => t.id === track.id);
      if (existing && (existing.status === 'queued' || existing.status === 'fetching' || existing.status === 'saving')) {
        useAppStore.getState().setDownloadsOpen(true);
        return;
      }
      const task: DlTask = {
        id: track.id,
        track,
        quality: q,
        status: 'queued',
        progress: 0,
        fallbackUsed: allowFallback,
      };
      set((s) => ({
        tasks: [task, ...s.tasks.filter((x) => x.id !== track.id)],
      }));
      useAppStore.getState().say(allowFallback ? 'Trying closest match...' : `Queued "${track.title}"`);
      pump();
    },

    enqueuePlaylist: (_name, tracks, qualityArg) => {
      const q = qualityArg || get().quality;
      const existingIds = new Set(
        get()
          .tasks.filter((t) => t.status === 'queued' || t.status === 'fetching' || t.status === 'saving')
          .map((t) => t.id)
      );
      const fresh: DlTask[] = tracks
        .filter((tr) => !existingIds.has(tr.id))
        .map((track) => ({
          id: track.id,
          track,
          quality: q,
          status: 'queued',
          progress: 0,
          fallbackUsed: false,
        }));
      if (!fresh.length) {
        useAppStore.getState().say('Already downloading');
        return;
      }
      set((s) => ({
        tasks: [...fresh, ...s.tasks.filter((x) => !fresh.some((f) => f.id === x.id))],
      }));
      useAppStore.getState().say(`Downloading ${fresh.length} ${fresh.length === 1 ? 'song' : 'songs'} to Downloads/Vibe Hai`);
      useAppStore.getState().setDownloadsOpen(true);
      pump();
    },

    pauseTask: async (id) => {
      const task = get().tasks.find((t) => t.id === id);
      if (!task?.resumable) return;
      updateTask(id, { status: 'paused' });
      try {
        await task.resumable.pauseAsync();
      } catch {}
    },

    resumeTask: async (id) => {
      const task = get().tasks.find((t) => t.id === id);
      if (!task) return;
      if (!task.resumable) {
        updateTask(id, { status: 'queued', progress: 0 });
        pump();
        return;
      }
      updateTask(id, { status: 'fetching' });
      activeDownloads.add(id);
      try {
        const res = await task.resumable.resumeAsync();
        if (res && res.status < 400) {
          updateTask(id, { status: 'saving', progress: 98 });
          const baseName = sanitizeFilename(
            `${task.track.title}${task.track.artist ? ' - ' + task.track.artist : ''}`
          );
          const savedPath = await saveToPublicDownloads(res.uri, `${baseName}.mp3`, 'audio/mpeg');
          updateTask(id, { status: 'done', progress: 100, savedPath, resumable: undefined });
          useAppStore.getState().say(`Saved ${task.track.title}`);
        } else {
          updateTask(id, { status: 'error', progress: 0, error: 'Could not resume download', resumable: undefined });
        }
      } catch {
        updateTask(id, { status: 'error', progress: 0, error: 'Resume failed', resumable: undefined });
      } finally {
        activeDownloads.delete(id);
        pump();
      }
    },

    retryTask: (id, allowFallback = false) => {
      const task = get().tasks.find((t) => t.id === id);
      if (!task) return;
      get().enqueueSong(task.track, task.quality, allowFallback);
    },

    cancelTask: async (id) => {
      const abort = activeAborts.get(id);
      if (abort) {
        try { abort(); } catch {}
        activeAborts.delete(id);
      }
      const task = get().tasks.find((t) => t.id === id);
      if (task?.resumable) {
        try { await task.resumable.cancelAsync(); } catch {}
      }
      if (task?.localUri) {
        await FileSystem.deleteAsync(task.localUri, { idempotent: true }).catch(() => {});
      }
      set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }));
    },

    clearFinished: () => {
      set((s) => ({
        tasks: s.tasks.filter((t) => t.status !== 'done' && t.status !== 'error'),
      }));
    },
  };
});
