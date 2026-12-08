import { create } from 'zustand';
import * as FileSystem from 'expo-file-system';
import { getApiBase, getToken } from '@/api/client';
import { endpoints } from '@/api/endpoints';
import type { T } from '@/api/types';
import { sanitizeFilename, saveToPublicDownloads } from '@/native/saver';
import { useAppStore } from './appStore';

export type DlQuality = '128' | '192' | '320';
export type DlStatus = 'queued' | 'fetching' | 'saving' | 'paused' | 'done' | 'error';

export type DlTask = {
  id: string;
  track: T;
  quality: DlQuality;
  status: DlStatus;
  progress: number; // 0..100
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
        pump();
      });
    }
  };

  const runTask = async (id: string) => {
    const task = get().tasks.find((t) => t.id === id);
    if (!task || task.status !== 'queued') return;

    const { track, quality, fallbackUsed } = task;
    updateTask(id, { status: 'fetching', progress: 4, error: undefined, errorCode: undefined, canFallback: false });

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
        errorCode: ticket.code,
        error: mapDownloadError(ticket.code, ticket.error),
      });
      return;
    }

    const baseName = sanitizeFilename(`${track.title}${track.artist ? ' - ' + track.artist : ''}`);
    const filename = `${baseName}.mp3`;
    const apiBase = await getApiBase();
    const tok = await getToken();

    // Candidate 0 = Primary (vibe-hai-download.ai.studio), Candidate 1 = Secondary (Render worker / server fallback)
    const candidates: string[] = [ticket.url];
    if (ticket.fallbackUrl && ticket.fallbackUrl !== ticket.url) {
      candidates.push(ticket.fallbackUrl);
    }

    let lastCode = '';
    let lastMsg = 'Download failed. Try again.';
    let lastCanFallback = false;

    for (let idx = 0; idx < candidates.length; idx++) {
      const hasNextCandidate = idx + 1 < candidates.length;
      const rawTarget = candidates[idx];
      const targetUrl = rawTarget.startsWith('/') ? `${apiBase}${rawTarget}` : rawTarget;
      const localUri = `${FileSystem.cacheDirectory}dl_${track.id}_${Date.now()}_${idx}.mp3`;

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
            const pct = Math.min(96, Math.max(5, Math.round((prog.totalBytesWritten / prog.totalBytesExpectedToWrite) * 95)));
            updateTask(id, { progress: pct });
          }
        }
      );

      updateTask(id, { resumable: downloadResumable, localUri, progress: idx === 0 ? 5 : 10 });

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

          // If primary failed and secondary Render worker exists, seamlessly try secondary
          if (hasNextCandidate) continue;

          // Auto-retry once on busy / rate_limited / timeout
          if ((code === 'busy' || code === 'rate_limited' || code === 'timeout') && !task.errorCode) {
            await new Promise((r) => setTimeout(r, 2500));
            updateTask(id, { status: 'queued', errorCode: code });
            return;
          }

          updateTask(id, {
            status: 'error',
            progress: 0,
            errorCode: code,
            canFallback,
            error: mapDownloadError(code, msg),
            resumable: undefined,
            localUri: undefined,
          });
          return;
        }

        // Verify downloaded file isn't empty/truncated
        const info = await FileSystem.getInfoAsync(res.uri).catch(() => null);
        const fileSize = info && 'size' in info && typeof info.size === 'number' ? info.size : 0;
        if (fileSize < 4096) {
          await FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});
          lastCode = 'unknown';
          lastMsg = 'Downloaded file was empty or incomplete.';
          if (hasNextCandidate) continue;
          updateTask(id, {
            status: 'error',
            progress: 0,
            errorCode: lastCode,
            error: lastMsg,
            resumable: undefined,
            localUri: undefined,
          });
          return;
        }

        const primarySource = hdrs['x-download-source'] || hdrs['X-Download-Source'];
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

        updateTask(id, { status: 'saving', progress: 98, matchedSource, matchedTitle });

        const savedPath = await saveToPublicDownloads(res.uri, filename, 'audio/mpeg');

        updateTask(id, {
          status: 'done',
          progress: 100,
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
        if (hasNextCandidate) continue;
      }
    }

    updateTask(id, {
      status: 'error',
      progress: 0,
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
