'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import {
  BITRATES,
  buildZipBlob,
  estimateBytes,
  fetchTrackMp3Blob,
  formatBytes,
  formatSourceName,
  safeFileName,
  triggerBrowserSave,
  type Bitrate,
} from '@/lib/mp3';
import { api, fmt, type T } from '@/lib/types';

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
    async (track: T, kbps: Bitrate = bitrate, tags: boolean = embedTags, fallback = false) => {
      setSongPrompt(null);
      setBitrate(kbps);
      setEmbedTags(tags);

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
        { key, track, bitrate: kbps, embedTags: tags, status: 'resolving', progress: 4 },
        ...prev.slice(0, 29),
      ]);

      try {
        const { blob, filename, matchedSource, matchedTitle } = await fetchTrackMp3Blob(
          track,
          kbps,
          tags,
          (pct, stage) => updateTask(key, { status: stage, progress: pct }),
          ctl.signal,
          { fallback: false },
        );
        const savedPath = await triggerBrowserSave(blob, filename, (pct) =>
          updateTask(key, { status: 'saving', progress: pct }),
        );
        const isMatchedFallback =
          matchedSource &&
          matchedSource !== 'youtube' &&
          !matchedSource.startsWith('rapidapi:') &&
          !matchedSource.startsWith('converter:');
        updateTask(key, {
          status: 'done',
          progress: 100,
          ...(matchedSource ? { matchedSource, matchedTitle } : {}),
        });
        if (isMatchedFallback) {
          say(`Saved ${track.title} (matched from ${formatSourceName(matchedSource)})`);
        } else {
          say(savedPath ? `Saved ${track.title} to Downloads/Vibe Hai` : `Saved ${track.title} (${kbps}k MP3)`);
        }
      } catch (e: any) {
        if (e?.name === 'AbortError') {
          updateTask(key, { status: 'canceled' });
        } else {
          updateTask(key, {
            status: 'error',
            error: e?.message || 'Download failed',
            errorCode: e?.code,
          });
          say(e?.message || 'Could not download MP3');
        }
      } finally {
        aborts.current.delete(key);
      }
    },
    [bitrate, embedTags, say, setBitrate, setEmbedTags, updateTask],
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
          return [{ key, track: tr, bitrate: kbps, embedTags: tags, status: 'resolving' as const, progress: 4 }, ...rest].slice(
            0,
            60,
          );
        });

        try {
          const { blob, filename, matchedSource, matchedTitle } = await fetchTrackMp3Blob(
            tr,
            kbps,
            tags,
            (pct, stage) => updateTask(key, { status: stage, progress: pct }),
            ctl.signal,
            { fallback: false },
          );

          if (batchCtrl.current.canceled) {
            updateTask(key, { status: 'canceled' });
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
          const isMatchedFallback = matchedSource && matchedSource !== 'youtube' && !matchedSource.startsWith('rapidapi:');
          updateTask(key, {
            status: 'done',
            progress: 100,
            ...(isMatchedFallback ? { matchedSource, matchedTitle } : {}),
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

  const openDownload = useCallback((track: T) => {
    setSongPrompt(track);
  }, []);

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

/** Snaptube-style MP3 quality bottom sheet + Playlist ZIP/Direct permission modal + Floating Download Drawer. */
export function DownloadOverlays({ mgr }: { mgr: ReturnType<typeof useDownloadManager> }) {
  const {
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
    startSongDownload,
    startPlaylistDownload,
    pauseBatch,
    resumeBatch,
    cancelBatch,
    cancelTask,
    retryTask,
    clearCompleted,
  } = mgr;

  const [plMode, setPlMode] = useState<'zip' | 'direct'>('zip');
  const [plKbps, setPlKbps] = useState<Bitrate>(bitrate);
  const [plTags, setPlTags] = useState(embedTags);
  const [permOk, setPermOk] = useState(true);

  useEffect(() => {
    setPlKbps(bitrate);
    setPlTags(embedTags);
  }, [bitrate, embedTags, listPrompt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (songPrompt) setSongPrompt(null);
      else if (listPrompt) setListPrompt(null);
      else if (drawerOpen) setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [songPrompt, listPrompt, drawerOpen, setSongPrompt, setListPrompt, setDrawerOpen]);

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

  const totalPlaylistSecs = listPrompt
    ? listPrompt.tracks.reduce((sum, t) => sum + (t.duration > 0 ? t.duration : 210), 0)
    : 0;
  const totalPlaylistEst = formatBytes(estimateBytes(totalPlaylistSecs, plKbps));

  return createPortal(
    <>
      {/* 1. Snaptube-Style Single Song MP3 Sheet */}
      {songPrompt && (
        <div className="dl-scrim" onMouseDown={() => setSongPrompt(null)} role="presentation">
          <section
            className="dl-sheet snaptube"
            role="dialog"
            aria-modal="true"
            aria-label={`Download ${songPrompt.title} as MP3`}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="dl-grab" aria-hidden="true" />
            <header className="dl-head">
              <img src={songPrompt.thumb} alt="" width={56} height={56} />
              <div className="dl-song-meta">
                <span className="dl-kicker">MP3 Audio Only</span>
                <h3>{songPrompt.title}</h3>
                <p>
                  {songPrompt.artist || 'Unknown artist'}
                  {songPrompt.duration ? ` · ${fmt(songPrompt.duration)}` : ''}
                </p>
              </div>
              <button type="button" className="ib" onClick={() => setSongPrompt(null)} aria-label="Close">
                <Icon n="x" size={18} />
              </button>
            </header>

            <div className="dl-opts" role="list">
              {BITRATES.map((opt, idx) => {
                const sizeText = formatBytes(estimateBytes(songPrompt.duration, opt.kbps));
                return (
                  <button
                    key={opt.kbps}
                    type="button"
                    className={'dl-opt' + (bitrate === opt.kbps ? ' on' : '')}
                    style={{ ['--i' as any]: idx }}
                    onClick={() => startSongDownload(songPrompt, opt.kbps, embedTags)}
                  >
                    <span className="dl-opt-ic">
                      <Icon n="mp3" size={20} />
                    </span>
                    <span className="dl-opt-info">
                      <b>
                        {opt.label}
                        {opt.tag && <em className="dl-rec"> · {opt.tag}</em>}
                      </b>
                      <span>{opt.desc}</span>
                    </span>
                    <span className="dl-opt-sz">~{sizeText}</span>
                  </button>
                );
              })}
            </div>

            <div className="dl-toggle-row">
              <div>
                <b>Embed cover art &amp; song tags</b>
                <span>Adds title, artist, and thumbnail to the MP3</span>
              </div>
              <button
                type="button"
                className={'switch' + (embedTags ? ' on' : '')}
                role="switch"
                aria-checked={embedTags}
                aria-label="Embed cover art and song tags"
                onClick={() => setEmbedTags(!embedTags)}
              >
                <i />
              </button>
            </div>

            <p className="dl-footnote">
              {workerConfigured
                ? scrapersEnabled
                  ? 'Converter scraping + high-speed server MP3 conversion active.'
                  : 'High-speed server MP3 conversion active.'
                : scrapersEnabled
                  ? 'Converter-first MP3 resolution active — playback continues uninterrupted.'
                  : 'Built-in browser MP3 encoder active — playback continues uninterrupted.'}
            </p>
          </section>
        </div>
      )}

      {/* 2. Playlist Permission & ZIP vs Direct Dialog */}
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

            <div className="dl-qpick">
              <span>MP3 Quality</span>
              <div className="dl-qbtns">
                {BITRATES.map((b) => (
                  <button
                    key={b.kbps}
                    type="button"
                    className={'chip' + (plKbps === b.kbps ? ' on' : '')}
                    onClick={() => setPlKbps(b.kbps)}
                  >
                    {b.kbps}k
                  </button>
                ))}
              </div>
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
                onClick={() => startPlaylistDownload(listPrompt.name, listPrompt.tracks, plMode, plKbps, plTags)}
              >
                <Icon n={plMode === 'zip' ? 'zip' : 'mp3'} size={18} />
                {plMode === 'zip' ? 'Allow & Download ZIP' : 'Allow & Download MP3s'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 3. Floating Active Downloads Pill */}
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
              ? `Downloading ${activeTasks[0].track.title} (${activeTasks[0].progress}%)`
              : `${tasks.filter((t) => t.status === 'done').length} MP3 ready`}
          </span>
          <Icon n="up" size={16} />
        </button>
      )}

      {/* 4. Expandable Downloads Queue Drawer */}
      {drawerOpen && (
        <div className="dl-scrim" onMouseDown={() => setDrawerOpen(false)} role="presentation">
          <section
            className="dl-sheet drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Downloads queue"
            onMouseDown={(e) => e.stopPropagation()}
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
                      {batch.mode === 'zip' ? 'ZIP archive' : 'Direct MP3s'} · {batch.bitrate}k · {batch.done}/{batch.total}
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
                return (
                  <div key={t.key} className="dl-item">
                    <img src={t.track.thumb} alt="" width={40} height={40} />
                    <div className={'dl-item-info' + (t.status === 'error' ? ' err-wrap' : '')}>
                      <b>{t.track.title}</b>
                      <span>
                        {t.bitrate}k MP3 ·{' '}
                        {t.status === 'resolving'
                          ? `Finding audio ${t.progress}%`
                          : t.status === 'fetching'
                          ? `Downloading ${t.progress}%`
                          : t.status === 'encoding'
                          ? `Converting to MP3 ${t.progress}%`
                          : t.status === 'saving'
                          ? `Saving to device ${t.progress}%`
                          : t.status === 'done'
                          ? t.matchedSource
                            ? t.matchedSource.startsWith('converter:') || t.matchedSource.startsWith('rapidapi:')
                              ? `Saved via ${formatSourceName(t.matchedSource)}`
                              : `Matched from ${formatSourceName(t.matchedSource)}: ${t.matchedTitle || t.track.title}`
                            : 'Saved'
                          : t.status === 'canceled'
                          ? 'Canceled'
                          : t.error || 'Failed'}
                      </span>
                      {busy && (
                        <div className="meter thin">
                          <i style={{ width: `${t.progress}%` }} />
                        </div>
                      )}
                    </div>
                    {busy ? (
                      <button type="button" className="ib" onClick={() => cancelTask(t.key)} aria-label="Cancel download">
                        <Icon n="x" size={16} />
                      </button>
                    ) : t.status === 'error' || t.status === 'canceled' ? (
                      <div className="dl-item-act">
                        <button type="button" className="btn sm" onClick={() => retryTask(t)}>
                          Retry
                        </button>
                      </div>
                    ) : (
                      <span className="dl-done-ic" aria-label="Saved">
                        <Icon n="check" size={18} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </>,
    document.body,
  );
}
