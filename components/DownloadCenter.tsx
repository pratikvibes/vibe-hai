'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import {
  buildZipBlob,
  estimateBytes,
  fetchTrackMp3Blob,
  formatBytes,
  formatSourceName,
  safeFileName,
  triggerBrowserSave,
  type Bitrate,
  type DlAttemptStep,
} from '@/lib/mp3';
import { api, type T } from '@/lib/types';

export type DlStatus = 'queued' | 'resolving' | 'fetching' | 'encoding' | 'saving' | 'done' | 'error' | 'canceled';

export interface DlTask {
  key: string;
  track: T;
  bitrate: Bitrate;
  embedTags: boolean;
  status: DlStatus;
  progress: number;
  error?: string;
  errorCode?: string;
  matchedSource?: string;
  matchedTitle?: string;
  attempts?: DlAttemptStep[];
  activeStage?: string;
}

export interface DlBatch {
  id: string;
  name: string;
  mode: 'zip' | 'direct';
  bitrate: Bitrate;
  embedTags: boolean;
  tracks: T[];
  total: number;
  done: number;
  failed: number;
  zipProgress: number;
  status: 'running' | 'paused' | 'zipping' | 'done' | 'canceled';
}

export function useDownloadManager(say: (msg: string) => void) {
  const [songPrompt, setSongPrompt] = useState<T | null>(null);
  const [listPrompt, setListPrompt] = useState<{ name: string; tracks: T[] } | null>(null);
  const [tasks, setTasks] = useState<DlTask[]>([]);
  const [batch, setBatch] = useState<DlBatch | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [workerConfigured, setWorkerConfigured] = useState<boolean | null>(null);
  const [scrapersEnabled, setScrapersEnabled] = useState<boolean>(true);

  const [bitrate, setBitrateState] = useState<Bitrate>(192);
  const [embedTags, setEmbedTagsState] = useState(true);

  const aborts = useRef<Map<string, AbortController>>(new Map());
  const batchCtrl = useRef<{ paused: boolean; canceled: boolean; files: { name: string; blob: Blob }[] }>({
    paused: false,
    canceled: false,
    files: [],
  });
  const tasksRef = useRef<DlTask[]>([]);
  tasksRef.current = tasks;

  useEffect(() => {
    try {
      const k = Number(localStorage.getItem('vh_dl_kbps'));
      if (k === 128 || k === 192 || k === 320) setBitrateState(k);
      if (localStorage.getItem('vh_dl_tags') === '0') setEmbedTagsState(false);
    } catch {}
    api('/api/download/status')
      .then((d) => {
        if (typeof d?.workerConfigured === 'boolean') setWorkerConfigured(d.workerConfigured);
        if (typeof d?.converterScrapersEnabled === 'boolean') setScrapersEnabled(d.converterScrapersEnabled);
      })
      .catch(() => {});
  }, []);

  const setBitrate = useCallback((k: Bitrate) => {
    setBitrateState(k);
    try {
      localStorage.setItem('vh_dl_kbps', String(k));
    } catch {}
  }, []);

  const setEmbedTags = useCallback((v: boolean) => {
    setEmbedTagsState(v);
    try {
      localStorage.setItem('vh_dl_tags', v ? '1' : '0');
    } catch {}
  }, []);

  const updateTask = useCallback((key: string, patch: Partial<DlTask>) => {
    setTasks((prev) => prev.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  }, []);

  const startSongDownload = useCallback(
    async (track: T, kbps: Bitrate = 192, tags: boolean = true) => {
      setSongPrompt(null);

      const existing = tasksRef.current.find(
        (t) =>
          t.track.id === track.id &&
          (t.status === 'resolving' || t.status === 'fetching' || t.status === 'encoding' || t.status === 'saving' || t.status === 'queued'),
      );
      if (existing) {
        setDrawerOpen(true);
        say('Already downloading this song');
        return;
      }

      const key = `${track.id}:${Date.now()}`;
      const ctl = new AbortController();
      aborts.current.set(key, ctl);

      setTasks((prev) => [
        { key, track, bitrate: kbps, embedTags: tags, status: 'resolving', progress: 4, attempts: [] },
        ...prev.slice(0, 29),
      ]);
      setDrawerOpen(true);

      try {
        const { blob, filename, matchedSource, matchedTitle, attempts } = await fetchTrackMp3Blob(
          track,
          kbps,
          tags,
          (pct, stage) => updateTask(key, { status: stage, progress: pct }),
          ctl.signal,
          {
            fallback: false,
            onTrace: (steps, activeStage) => updateTask(key, { attempts: steps, activeStage }),
          },
        );
        const savedPath = await triggerBrowserSave(blob, filename, (pct) =>
          updateTask(key, { status: 'saving', progress: pct }),
        );
        updateTask(key, {
          status: 'done',
          progress: 100,
          activeStage: undefined,
          ...(attempts ? { attempts } : {}),
          ...(matchedSource ? { matchedSource, matchedTitle } : {}),
        });
        say(savedPath ? `Saved ${track.title} to Downloads/Vibe Hai` : `Saved ${track.title} (MP3)`);
      } catch (e: any) {
        if (e?.name === 'AbortError') {
          updateTask(key, { status: 'canceled', activeStage: undefined });
        } else {
          updateTask(key, {
            status: 'error',
            activeStage: undefined,
            error: e?.message || 'Download failed',
            errorCode: e?.code,
          });
          say(e?.message || 'Could not download MP3');
        }
      } finally {
        aborts.current.delete(key);
      }
    },
    [say, updateTask],
  );

  const runPlaylistTracks = useCallback(
    async (
      batchId: string,
      name: string,
      tracksToRun: T[],
      mode: 'zip' | 'direct',
      kbps: Bitrate,
      tags: boolean,
      initialDone: number,
      totalCount: number,
    ) => {
      let done = initialDone;
      let failed = 0;

      for (let i = 0; i < tracksToRun.length; i++) {
        while (batchCtrl.current.paused && !batchCtrl.current.canceled) {
          await new Promise((r) => setTimeout(r, 250));
        }
        if (batchCtrl.current.canceled) {
          setBatch((b) => (b && b.id === batchId ? { ...b, status: 'canceled' } : b));
          return;
        }

        const tr = tracksToRun[i];
        const key = `batch:${batchId}:${tr.id}:${i}`;
        const ctl = new AbortController();
        aborts.current.set(key, ctl);

        setTasks((prev) => {
          const rest = prev.filter((x) => !(x.track.id === tr.id && x.key.startsWith(`batch:${batchId}:`)));
          return [{ key, track: tr, bitrate: kbps, embedTags: tags, status: 'resolving' as const, progress: 4, attempts: [] }, ...rest].slice(
            0,
            60,
          );
        });

        try {
          const { blob, filename, matchedSource, matchedTitle, attempts } = await fetchTrackMp3Blob(
            tr,
            kbps,
            tags,
            (pct, stage) => updateTask(key, { status: stage, progress: pct }),
            ctl.signal,
            {
              fallback: false,
              onTrace: (steps, activeStage) => updateTask(key, { attempts: steps, activeStage }),
            },
          );

          if (batchCtrl.current.canceled) {
            updateTask(key, { status: 'canceled', activeStage: undefined });
            break;
          }

          if (mode === 'zip') {
            batchCtrl.current.files.push({ name: filename, blob });
          } else {
            await triggerBrowserSave(blob, filename, (pct) =>
              updateTask(key, { status: 'saving', progress: pct }),
            );
            await new Promise((r) => setTimeout(r, 200));
          }
          done++;
          updateTask(key, {
            status: 'done',
            progress: 100,
            activeStage: undefined,
            ...(attempts ? { attempts } : {}),
            ...(matchedSource ? { matchedSource, matchedTitle } : {}),
          });
        } catch (e: any) {
          if (e?.name === 'AbortError' || batchCtrl.current.canceled) {
            updateTask(key, { status: 'canceled' });
            break;
          }
          failed++;
          updateTask(key, {
            status: 'error',
            error: e?.message || 'Failed',
            errorCode: e?.code,
          });
        } finally {
          aborts.current.delete(key);
        }

        setBatch((b) => (b && b.id === batchId ? { ...b, done, failed } : b));
      }

      if (batchCtrl.current.canceled) {
        setBatch((b) => (b && b.id === batchId ? { ...b, status: 'canceled' } : b));
        return;
      }

      if (mode === 'zip' && batchCtrl.current.files.length > 0) {
        setBatch((b) => (b && b.id === batchId ? { ...b, status: 'zipping', zipProgress: 5 } : b));
        const zipBlob = await buildZipBlob(batchCtrl.current.files, (zp) => {
          setBatch((b) => (b && b.id === batchId ? { ...b, zipProgress: zp } : b));
        });
        const cleanListName = safeFileName({ id: 'playlist', title: name || 'Vibe Hai Playlist', artist: '' });
        const savedZip = await triggerBrowserSave(zipBlob, `${cleanListName}.zip`, (zp) => {
          setBatch((b) => (b && b.id === batchId ? { ...b, zipProgress: Math.max(90, zp) } : b));
        });
        say(
          savedZip
            ? `Saved ${cleanListName}.zip to Downloads/Vibe Hai`
            : `Saved ${cleanListName}.zip (${batchCtrl.current.files.length} MP3s)`,
        );
      } else if (mode === 'direct' && done > 0) {
        say(`Saved ${done} MP3 ${done === 1 ? 'song' : 'songs'}`);
      } else if (done === 0) {
        say('No songs could be downloaded');
      }

      setBatch((b) => (b && b.id === batchId ? { ...b, status: 'done', done, failed, zipProgress: 100 } : b));
    },
    [say, updateTask],
  );

  const startPlaylistDownload = useCallback(
    async (name: string, tracks: T[], mode: 'zip' | 'direct', kbps: Bitrate = bitrate, tags: boolean = embedTags) => {
      setListPrompt(null);
      setBitrate(kbps);
      setEmbedTags(tags);
      if (!tracks.length) {
        say('This playlist has no songs to download');
        return;
      }

      batchCtrl.current.canceled = true;
      for (const [k, c] of aborts.current.entries()) {
        if (k.startsWith('batch:')) {
          c.abort();
          aborts.current.delete(k);
        }
      }

      const id = String(Date.now());
      batchCtrl.current = { paused: false, canceled: false, files: [] };

      setBatch({
        id,
        name,
        mode,
        bitrate: kbps,
        embedTags: tags,
        tracks,
        total: tracks.length,
        done: 0,
        failed: 0,
        zipProgress: 0,
        status: 'running',
      });
      setDrawerOpen(true);

      await runPlaylistTracks(id, name, tracks, mode, kbps, tags, 0, tracks.length);
    },
    [bitrate, embedTags, runPlaylistTracks, say, setBitrate, setEmbedTags],
  );

  const pauseBatch = useCallback(() => {
    batchCtrl.current.paused = true;
    setBatch((b) => (b && b.status === 'running' ? { ...b, status: 'paused' } : b));
  }, []);

  const resumeBatch = useCallback(() => {
    batchCtrl.current.paused = false;
    setBatch((b) => (b && b.status === 'paused' ? { ...b, status: 'running' } : b));
  }, []);

  const cancelBatch = useCallback(() => {
    batchCtrl.current.canceled = true;
    batchCtrl.current.paused = false;
    for (const [k, c] of aborts.current.entries()) {
      if (k.startsWith('batch:')) {
        c.abort();
        aborts.current.delete(k);
      }
    }
    setBatch((b) => (b ? { ...b, status: 'canceled' } : null));
    say('Playlist download canceled');
  }, [say]);

  const cancelTask = useCallback((key: string) => {
    const ctl = aborts.current.get(key);
    if (ctl) {
      ctl.abort();
      aborts.current.delete(key);
    }
    setTasks((prev) => prev.map((t) => (t.key === key ? { ...t, status: 'canceled' } : t)));
  }, []);

  const retryTask = useCallback(
    (task: DlTask) => {
      setTasks((prev) => prev.filter((t) => t.key !== task.key));
      startSongDownload(task.track, task.bitrate, task.embedTags);
    },
    [startSongDownload],
  );

  const clearCompleted = useCallback(() => {
    setTasks((prev) =>
      prev.filter(
        (t) => t.status === 'resolving' || t.status === 'fetching' || t.status === 'encoding' || t.status === 'saving' || t.status === 'queued',
      ),
    );
    setBatch((b) => (b && (b.status === 'running' || b.status === 'paused' || b.status === 'zipping') ? b : null));
  }, []);

  const openDownload = useCallback(
    (track: T) => {
      startSongDownload(track, 192, true);
    },
    [startSongDownload],
  );

  const openPlaylistDownload = useCallback(
    (name: string, tracks: T[]) => {
      if (!tracks.length) {
        say('This playlist is empty');
        return;
      }
      setListPrompt({ name, tracks });
    },
    [say],
  );

  const dlState = useCallback(
    (trackId: string): { status: DlStatus; progress: number } | null => {
      const active = tasks.find(
        (t) =>
          t.track.id === trackId &&
          (t.status === 'resolving' ||
            t.status === 'fetching' ||
            t.status === 'encoding' ||
            t.status === 'saving' ||
            t.status === 'queued'),
      );
      if (active) return { status: active.status, progress: active.progress };
      const recent = tasks.find((t) => t.track.id === trackId && t.status === 'done');
      if (recent) return { status: 'done', progress: 100 };
      return null;
    },
    [tasks],
  );

  return {
    songPrompt,
    setSongPrompt,
    listPrompt,
    setListPrompt,
    tasks,
    batch,
    drawerOpen,
    setDrawerOpen,
    workerConfigured,
    scrapersEnabled,
    bitrate,
    setBitrate,
    embedTags,
    setEmbedTags,
    openDownload,
    openPlaylistDownload,
    startSongDownload,
    startPlaylistDownload,
    pauseBatch,
    resumeBatch,
    cancelBatch,
    cancelTask,
    retryTask,
    clearCompleted,
    dlState,
  };
}

/** Animated MP3 download icon button with live SVG progress ring and completion checkmark morph. */
export function DlIconBtn({
  track,
  state,
  onClick,
  size = 18,
  className = 'ib dlbtn',
  label,
}: {
  track: T;
  state: { status: DlStatus; progress: number } | null;
  onClick: (e: React.MouseEvent) => void;
  size?: number;
  className?: string;
  label?: string;
}) {
  const active =
    state &&
    (state.status === 'resolving' ||
      state.status === 'fetching' ||
      state.status === 'encoding' ||
      state.status === 'saving' ||
      state.status === 'queued');
  const done = state?.status === 'done';
  const r = 9;
  const circ = 2 * Math.PI * r;
  const offset = circ - ((state?.progress || 0) / 100) * circ;

  return (
    <button
      type="button"
      className={className + (active ? ' busy' : '') + (done ? ' done' : '')}
      onClick={onClick}
      aria-label={
        label ||
        (active
          ? `Downloading ${track.title}: ${state?.progress || 0}%`
          : done
          ? `Downloaded ${track.title}`
          : `Download ${track.title} as MP3`)
      }
      title={active ? `${state?.progress || 0}%` : done ? 'MP3 saved (tap to download again)' : 'Download MP3'}
    >
      {active ? (
        <svg viewBox="0 0 24 24" width={size} height={size} className="dl-ring" aria-hidden="true">
          <circle cx="12" cy="12" r={r} className="dl-ring-bg" />
          <circle
            cx="12"
            cy="12"
            r={r}
            className="dl-ring-fg"
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
      ) : done ? (
        <Icon n="check" size={size} />
      ) : (
        <Icon n="mp3" size={size} />
      )}
    </button>
  );
}

function TimelineSteps({ task }: { task: DlTask }) {
  const attempts = task.attempts || [];
  const hasWorked = attempts.some((a) => a.status === 'worked');
  const busy =
    task.status === 'resolving' ||
    task.status === 'fetching' ||
    task.status === 'encoding' ||
    task.status === 'saving' ||
    task.status === 'queued';

  const deliveryStep: { label: string; status: 'trying' | 'worked' | 'failed'; detail?: string } | null =
    task.status === 'done'
      ? {
          label: 'Saved to device',
          status: 'worked',
          detail: task.matchedSource ? `MP3 ready via ${formatSourceName(task.matchedSource)}` : 'MP3 saved with cover & tags',
        }
      : hasWorked && (task.status === 'fetching' || task.status === 'encoding' || task.status === 'saving')
      ? {
          label:
            task.status === 'fetching'
              ? `Downloading audio (${task.progress}%)`
              : task.status === 'encoding'
              ? `Adding cover & tags (${task.progress}%)`
              : `Saving MP3 (${task.progress}%)`,
          status: 'trying',
        }
      : null;

  const nodes: { key: string; service: string; status: 'trying' | 'failed' | 'worked'; detail?: string }[] =
    attempts.length > 0
      ? [
          ...attempts.map((a, idx) => ({
            key: `${a.service}-${idx}`,
            service: a.service,
            status: a.status,
            detail: a.detail,
          })),
          ...(deliveryStep
            ? [{ key: '__delivery__', service: deliveryStep.label, status: deliveryStep.status, detail: deliveryStep.detail }]
            : []),
        ]
      : busy
      ? [
          {
            key: '__init__',
            service: task.activeStage || 'Connecting to sources',
            status: 'trying',
            detail: 'Checking available audio providers',
          },
        ]
      : task.status === 'error'
      ? [
          {
            key: '__err__',
            service: 'Download failed',
            status: 'failed',
            detail: task.error || 'Could not fetch MP3',
          },
        ]
      : [];

  if (!nodes.length) {
    return <p className="dl-tl-empty">Waiting for source route...</p>;
  }

  return (
    <ol className="dl-tl" aria-label="Download source timeline">
      {nodes.map((node, idx) => {
        const isLast = idx === nodes.length - 1;
        return (
          <li key={node.key} className={`dl-tl-item ${node.status}`}>
            <div className="dl-tl-rail" aria-hidden="true">
              <span className={`dl-tl-dot ${node.status}`}>
                {node.status === 'worked' ? '✓' : node.status === 'failed' ? '✕' : ''}
              </span>
              {!isLast && <span className={`dl-tl-line ${node.status}`} />}
            </div>
            <div className="dl-tl-body">
              <div className="dl-tl-row">
                <b className="dl-tl-name">{node.service}</b>
                <span className={`dl-tl-state ${node.status}`}>
                  {node.status === 'worked' ? 'Worked' : node.status === 'failed' ? 'Failed' : 'Trying...'}
                </span>
              </div>
              {node.detail && <p className="dl-tl-detail">{node.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function summarizeAttempts(task: DlTask): string {
  const list = task.attempts || [];
  if (!list.length) return '';
  const failed = list.filter((a) => a.status === 'failed').length;
  const worked = list.find((a) => a.status === 'worked');
  const trying = list.find((a) => a.status === 'trying');
  if (trying) {
    return failed > 0 ? `${failed} failed · Trying ${trying.service}` : `Trying ${trying.service}...`;
  }
  if (worked) {
    return failed > 0 ? `${failed} failed · ${worked.service} worked` : `${worked.service} worked`;
  }
  if (failed > 0) {
    return `${failed} ${failed === 1 ? 'source' : 'sources'} failed`;
  }
  return '';
}

/** Playlist ZIP/Direct modal + Floating Download Pill + Connected Dual-Panel PC Drawer & Mobile Accordion Drawer. */
export function DownloadOverlays({ mgr }: { mgr: ReturnType<typeof useDownloadManager> }) {
  const {
    listPrompt,
    setListPrompt,
    tasks,
    batch,
    drawerOpen,
    setDrawerOpen,
    startPlaylistDownload,
    pauseBatch,
    resumeBatch,
    cancelBatch,
    cancelTask,
    retryTask,
    clearCompleted,
  } = mgr;

  const [plMode, setPlMode] = useState<'zip' | 'direct'>('zip');
  const [permOk, setPermOk] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [sidecarOpen, setSidecarOpen] = useState(true);
  const lastTopKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const topKey = tasks[0]?.key || null;
    if (topKey && topKey !== lastTopKeyRef.current) {
      lastTopKeyRef.current = topKey;
      setSelectedKey(topKey);
      setSidecarOpen(true);
      return;
    }
    if (!topKey) {
      lastTopKeyRef.current = null;
      setSelectedKey(null);
      return;
    }
    if (selectedKey && !tasks.some((t) => t.key === selectedKey)) {
      setSelectedKey(topKey);
    }
  }, [tasks, selectedKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (listPrompt) setListPrompt(null);
      else if (drawerOpen) setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listPrompt, drawerOpen, setListPrompt, setDrawerOpen]);

  if (typeof document === 'undefined') return null;

  const activeTasks = tasks.filter(
    (t) =>
      t.status === 'resolving' ||
      t.status === 'fetching' ||
      t.status === 'encoding' ||
      t.status === 'saving' ||
      t.status === 'queued',
  );
  const hasVisibleQueue = tasks.length > 0 || !!batch;
  const batchRunning = batch && (batch.status === 'running' || batch.status === 'paused' || batch.status === 'zipping');

  const inspectedTask =
    (selectedKey ? tasks.find((t) => t.key === selectedKey) : null) || activeTasks[0] || tasks[0] || null;
  const showSidecar = !!inspectedTask && sidecarOpen;

  const totalPlaylistSecs = listPrompt
    ? listPrompt.tracks.reduce((sum, t) => sum + (t.duration > 0 ? t.duration : 210), 0)
    : 0;
  const totalPlaylistEst = formatBytes(estimateBytes(totalPlaylistSecs, 192));

  return createPortal(
    <>
      {/* 1. Playlist Permission & ZIP vs Direct Dialog */}
      {listPrompt && (
        <div className="dl-scrim" onMouseDown={() => setListPrompt(null)} role="presentation">
          <section
            className="dl-sheet playlist"
            role="dialog"
            aria-modal="true"
            aria-label={`Download ${listPrompt.name}`}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="dl-grab" aria-hidden="true" />
            <header className="dl-head simple">
              <div className="dl-song-meta">
                <span className="dl-kicker">Playlist MP3 Download</span>
                <h3>{listPrompt.name}</h3>
                <p>
                  {listPrompt.tracks.length} {listPrompt.tracks.length === 1 ? 'song' : 'songs'} · ~{totalPlaylistEst} total
                </p>
              </div>
              <button type="button" className="ib" onClick={() => setListPrompt(null)} aria-label="Close">
                <Icon n="x" size={18} />
              </button>
            </header>

            <div className="dl-modes" role="radiogroup" aria-label="Download method">
              <button
                type="button"
                role="radio"
                aria-checked={plMode === 'zip'}
                className={'dl-mode' + (plMode === 'zip' ? ' on' : '')}
                onClick={() => setPlMode('zip')}
              >
                <Icon n="zip" size={22} />
                <div>
                  <b>
                    Single ZIP File <em>· Recommended</em>
                  </b>
                  <span>Packs all MP3s into one clean .zip archive. No multiple-file browser popups.</span>
                </div>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={plMode === 'direct'}
                className={'dl-mode' + (plMode === 'direct' ? ' on' : '')}
                onClick={() => setPlMode('direct')}
              >
                <Icon n="mp3" size={22} />
                <div>
                  <b>Direct MP3 Files</b>
                  <span>Saves each song straight to Downloads one by one (browser may ask permission).</span>
                </div>
              </button>
            </div>

            <label className="dl-perm">
              <input type="checkbox" checked={permOk} onChange={(e) => setPermOk(e.target.checked)} />
              <span>
                Allow Vibe Hai to download {listPrompt.tracks.length} MP3{' '}
                {listPrompt.tracks.length === 1 ? 'file' : 'files'} (~{totalPlaylistEst}) to this device
                {plMode === 'direct' ? ' and trigger sequential file saves' : ''}.
              </span>
            </label>

            <div className="dl-actions">
              <button type="button" className="btn" onClick={() => setListPrompt(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn solid"
                disabled={!permOk}
                onClick={() => startPlaylistDownload(listPrompt.name, listPrompt.tracks, plMode, 192, true)}
              >
                <Icon n={plMode === 'zip' ? 'zip' : 'mp3'} size={18} />
                {plMode === 'zip' ? 'Allow & Download ZIP' : 'Allow & Download MP3s'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 2. Floating Active Downloads Pill */}
      {hasVisibleQueue && !drawerOpen && (
        <button
          type="button"
          className={'dl-pill' + (activeTasks.length || batchRunning ? ' live' : '')}
          onClick={() => setDrawerOpen(true)}
          aria-label="Open downloads manager"
        >
          <span className="dl-pill-ic">
            {activeTasks.length || batchRunning ? (
              <span className="spin" aria-hidden="true" />
            ) : (
              <Icon n="check" size={16} />
            )}
          </span>
          <span className="dl-pill-t">
            {batchRunning && batch
              ? batch.status === 'zipping'
                ? `Zipping ${batch.name} (${batch.zipProgress}%)`
                : `${batch.status === 'paused' ? 'Paused' : 'Downloading'} ${batch.done}/${batch.total}`
              : activeTasks.length
              ? activeTasks[0].activeStage && activeTasks[0].status === 'resolving'
                ? `${activeTasks[0].activeStage}`
                : `Downloading ${activeTasks[0].track.title} (${activeTasks[0].progress}%)`
              : `${tasks.filter((t) => t.status === 'done').length} MP3 ready`}
          </span>
          <Icon n="up" size={16} />
        </button>
      )}

      {/* 3. Expandable Downloads Queue Drawer + Connected PC Sidecar Vertical Timeline */}
      {drawerOpen && (
        <div className="dl-scrim" onMouseDown={() => setDrawerOpen(false)} role="presentation">
          <div className={'dl-stage' + (showSidecar ? ' paired' : '')} onMouseDown={(e) => e.stopPropagation()}>
            <section
              className="dl-sheet drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Downloads queue"
            >
              <div className="dl-grab" aria-hidden="true" />
              <header className="dl-dhead">
                <div>
                  <h3>MP3 Downloads</h3>
                  <p>
                    {activeTasks.length
                      ? `${activeTasks.length} active`
                      : `${tasks.filter((t) => t.status === 'done').length} completed`}
                  </p>
                </div>
                <div className="dl-dhead-act">
                  {tasks.length > 0 && !showSidecar && (
                    <button
                      type="button"
                      className="qclear dl-pc-only"
                      onClick={() => {
                        if (!selectedKey && tasks[0]) setSelectedKey(tasks[0].key);
                        setSidecarOpen(true);
                      }}
                    >
                      Source log
                    </button>
                  )}
                  {tasks.some((t) => t.status === 'done' || t.status === 'error' || t.status === 'canceled') && (
                    <button type="button" className="qclear" onClick={clearCompleted}>
                      Clear done
                    </button>
                  )}
                  <button type="button" className="ib" onClick={() => setDrawerOpen(false)} aria-label="Minimize">
                    <Icon n="down" size={18} />
                  </button>
                </div>
              </header>

              {batch && (
                <div className="dl-batch">
                  <div className="dl-batch-top">
                    <div>
                      <b>{batch.name}</b>
                      <span>
                        {batch.mode === 'zip' ? 'ZIP archive' : 'Direct MP3s'} · {batch.done}/{batch.total}
                        {batch.failed > 0 ? ` (${batch.failed} skipped)` : ''}
                      </span>
                    </div>
                    <div className="dl-batch-btns">
                      {batch.status === 'running' && (
                        <button type="button" className="btn sm" onClick={pauseBatch}>
                          Pause
                        </button>
                      )}
                      {batch.status === 'paused' && (
                        <button type="button" className="btn sm solid" onClick={resumeBatch}>
                          Resume
                        </button>
                      )}
                      {(batch.status === 'running' || batch.status === 'paused') && (
                        <button type="button" className="btn sm danger" onClick={cancelBatch}>
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="meter">
                    <i
                      style={{
                        width:
                          (batch.status === 'zipping'
                            ? batch.zipProgress
                            : Math.round(((batch.done + batch.failed) / Math.max(1, batch.total)) * 100)) + '%',
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="dl-list">
                {!tasks.length && !batch && (
                  <p className="mute pad">Tap the MP3 icon on any song or playlist to save it offline.</p>
                )}
                {tasks.map((t) => {
                  const busy =
                    t.status === 'resolving' ||
                    t.status === 'fetching' ||
                    t.status === 'encoding' ||
                    t.status === 'saving' ||
                    t.status === 'queued';
                  const isSelected = inspectedTask?.key === t.key;
                  const isMobileOpen = selectedKey === t.key;
                  const summary = summarizeAttempts(t);
                  return (
                    <div key={t.key} className={'dl-item-wrap' + (isSelected ? ' sel' : '')}>
                      <div
                        className="dl-item"
                        role="button"
                        tabIndex={0}
                        aria-expanded={isMobileOpen}
                        onClick={() => {
                          if (typeof window !== 'undefined' && window.innerWidth < 760) {
                            setSelectedKey((prev) => (prev === t.key ? null : t.key));
                          } else {
                            setSelectedKey(t.key);
                            setSidecarOpen(true);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (typeof window !== 'undefined' && window.innerWidth < 760) {
                              setSelectedKey((prev) => (prev === t.key ? null : t.key));
                            } else {
                              setSelectedKey(t.key);
                              setSidecarOpen(true);
                            }
                          }
                        }}
                      >
                        <img src={t.track.thumb} alt="" width={40} height={40} />
                        <div className={'dl-item-info' + (t.status === 'error' ? ' err-wrap' : '')}>
                          <b>{t.track.title}</b>
                          <span>
                            {t.status === 'resolving'
                              ? summary || t.activeStage || `Finding audio ${t.progress}%`
                              : t.status === 'fetching'
                              ? `Downloading ${t.progress}%`
                              : t.status === 'encoding'
                              ? `Adding cover & tags ${t.progress}%`
                              : t.status === 'saving'
                              ? `Saving to device ${t.progress}%`
                              : t.status === 'done'
                              ? summary || (t.matchedSource ? `Saved via ${formatSourceName(t.matchedSource)}` : 'Saved')
                              : t.status === 'canceled'
                              ? 'Canceled'
                              : summary || t.error || 'Failed'}
                          </span>
                          {busy && (
                            <div className="meter thin">
                              <i style={{ width: `${t.progress}%` }} />
                            </div>
                          )}
                        </div>
                        <div className="dl-item-act" onClick={(e) => e.stopPropagation()}>
                          {busy ? (
                            <button type="button" className="ib" onClick={() => cancelTask(t.key)} aria-label="Cancel download">
                              <Icon n="x" size={16} />
                            </button>
                          ) : t.status === 'error' || t.status === 'canceled' ? (
                            <button type="button" className="btn sm" onClick={() => retryTask(t)}>
                              Retry
                            </button>
                          ) : (
                            <span className="dl-done-ic" aria-label="Saved">
                              <Icon n="check" size={18} />
                            </span>
                          )}
                          <span className={'dl-chev' + (isMobileOpen ? ' open' : '')} aria-hidden="true">
                            <Icon n="down" size={14} />
                          </span>
                        </div>
                      </div>

                      {/* Mobile Web inline collapsible vertical timeline */}
                      {isMobileOpen && (
                        <div className="dl-inline-tl">
                          <TimelineSteps task={t} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Connected PC Right-Side Vertical Timeline Pop-up */}
            {showSidecar && inspectedTask && (
              <>
                <div className="dl-bridge" aria-hidden="true">
                  <span />
                </div>
                <aside className="dl-sidecar" aria-label="Live download source timeline">
                  <header className="dl-side-head">
                    <img src={inspectedTask.track.thumb} alt="" width={36} height={36} />
                    <div className="dl-side-meta">
                      <h4>{inspectedTask.track.title}</h4>
                      <p>
                        {inspectedTask.attempts?.length
                          ? `Source timeline · ${inspectedTask.attempts.length} ${inspectedTask.attempts.length === 1 ? 'source checked' : 'sources checked'}`
                          : 'Source timeline'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="ib"
                      onClick={() => setSidecarOpen(false)}
                      aria-label="Hide source timeline"
                    >
                      <Icon n="x" size={16} />
                    </button>
                  </header>
                  <div className="dl-side-body">
                    <TimelineSteps task={inspectedTask} />
                  </div>
                </aside>
              </>
            )}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
