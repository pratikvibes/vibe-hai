import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { endpoints } from '@/api/endpoints';
import type { AbLoop, Lyr, T } from '@/api/types';
import { useAppStore } from './appStore';

export type EngineMode = 'stream' | 'iframe';

export type PlayerBridge = {
  loadAndPlay: (track: T, startSeconds?: number, autoplay?: boolean) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  setVolume: (vol0to100: number) => Promise<void>;
  stop: () => Promise<void>;
  /** drop the natively pre-queued next song (queue / shuffle / repeat changed) */
  invalidatePreload?: () => void;
  /** let the native player loop the current song by itself (works with screen locked) */
  setRepeatOne?: (on: boolean) => void;
};

let activeBridge: PlayerBridge | null = null;
export function registerPlayerBridge(bridge: PlayerBridge | null) {
  activeBridge = bridge;
}

// Non-reactive playback telemetry refs mirroring AppProvider.tsx
let nowTrack: { t: T; prev: string; max: number; dur: number; played: boolean } | null = null;
let lastPlayedId = '';
let lastPlayedAt = 0;
let intentSession: { id: string; title: string; artist: string; query: string; n: number } | null = null;
let recentSkips: { id: string; title: string; artist: string }[] = [];
const playedIds = new Set<string>();
let loggedHistoryKey = '';
let bumpCounter = 0;
let saveQueueTimer: ReturnType<typeof setTimeout> | null = null;
let fetchingAuto = false;
let triedAutoKey = '';
// index that next() will pick; shared with the native preloader so both always agree (shuffle!)
let plannedIdx: number | null = null;
let lastAbJump = 0;

function reportEvent(
  kind: 'finish' | 'skip' | 'part' | 'search' | 'like',
  t: T,
  o: { seconds?: number; prev?: string; auto?: boolean; query?: string } = {}
) {
  endpoints
    .event({
      kind,
      id: t.id,
      title: t.title,
      artist: t.artist,
      thumb: t.thumb,
      duration: t.duration || 0,
      seconds: Math.round(o.seconds || 0),
      prev: o.prev || '',
      auto: !!o.auto,
      query: o.query || '',
    })
    .catch(() => {});
}

function flushPreviousTrack() {
  const old = nowTrack;
  if (old && old.played) {
    const d = old.dur || old.t.duration || 0;
    const kind = d > 0 && old.max >= d * 0.85 ? 'finish' : old.max < 30 ? 'skip' : 'part';
    reportEvent(kind, old.t, { seconds: old.max, prev: old.prev, auto: !!old.t.auto });
    if (kind === 'skip' && old.t.auto) {
      recentSkips = [...recentSkips.slice(-19), { id: old.t.id, title: old.t.title, artist: old.t.artist }];
    }
    if (intentSession) intentSession.n += 1;
    lastPlayedId = old.t.id;
    lastPlayedAt = Date.now();
  }
  if (Date.now() - lastPlayedAt > 30 * 60 * 1000) lastPlayedId = '';
}

type PlayerState = {
  queue: T[];
  idx: number;
  qLoaded: boolean;
  playing: boolean;
  buffering: boolean;
  cur: number;
  dur: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  inList: boolean;
  autoplay: boolean;
  autoBusy: boolean;
  ctxName: string;
  vol: number;
  engineMode: EngineMode;
  lyr: Lyr;
  offset: number;
  lyricsLoading: boolean;
  streamError: string;
  ab: AbLoop;

  initPlayerState: () => Promise<void>;
  setEngineMode: (m: EngineMode) => void;
  setPlaying: (v: boolean) => void;
  setBuffering: (v: boolean) => void;
  setProgress: (cur: number, dur?: number) => void;
  setStreamError: (msg: string) => void;

  playNow: (list: T[], i?: number, name?: string, isList?: boolean) => Promise<void>;
  go: (i: number) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  toggle: () => Promise<void>;
  next: (auto?: boolean) => Promise<void>;
  prev: () => Promise<void>;
  seekTo: (s: number) => Promise<void>;

  addQ: (t: T) => void;
  addNext: (t: T) => void;
  moveQ: (from: number, to: number) => void;
  removeQ: (i: number) => void;
  clearQ: () => void;

  setShuffle: (on: boolean) => void;
  cycleRepeat: () => void;
  setAutoplay: (on: boolean) => void;
  setVol: (v: number) => void;
  setTemporaryVolume: (v: number | null) => void;
  setOffset: (v: number) => void;
  setAb: (next: Partial<AbLoop>, jumpIfOutside?: boolean) => void;
  clearAb: () => void;
  toggleAb: () => void;
  loadLyrics: (t: T) => Promise<void>;
  fillAutoplay: () => Promise<number>;
  savePositionNow: () => void;
  /** the song that will naturally follow the current one (used to queue it natively in advance) */
  peekNext: () => T | null;
  /** native player already moved to the preloaded song: sync UI/queue without reloading audio */
  advanceNative: (trackId: string) => void;
};

export const usePlayerStore = create<PlayerState>((set, get) => {
  const scheduleQueuePut = () => {
    if (!get().qLoaded) return;
    if (saveQueueTimer) clearTimeout(saveQueueTimer);
    saveQueueTimer = setTimeout(() => {
      const { queue, idx, cur } = get();
      endpoints.putQueue(queue, idx, Math.floor(cur)).catch(() => {});
    }, 800);
  };

  const maybeTopUpAutoplay = () => {
    const { qLoaded, queue, idx, repeat, autoplay } = get();
    const curTrack = queue[idx];
    if (!qLoaded || !curTrack || repeat === 'all' || !autoplay) return;
    if (queue.length - idx - 1 >= 6) return;
    const key = `${queue[queue.length - 1]?.id || ''}:${queue.length}`;
    if (triedAutoKey === key) return;
    triedAutoKey = key;
    get().fillAutoplay();
  };

  const activateTrack = async (t: T, startPos = 0, shouldPlay = true, native = false) => {
    flushPreviousTrack();
    bumpCounter += 1;
    nowTrack = { t, prev: lastPlayedId, max: startPos, dur: t.duration || 0, played: false };
    loggedHistoryKey = '';
    playedIds.add(t.id);
    lastAbJump = 0;
    set({
      cur: startPos,
      dur: t.duration || 0,
      streamError: '',
      ab: { start: null, end: null, active: false },
    });
    get().loadLyrics(t);
    maybeTopUpAutoplay();
    if (native) {
      // audio is already playing natively; only the bookkeeping above was needed
      set({ playing: true, buffering: false });
      return;
    }
    try {
      activeBridge?.setRepeatOne?.(get().repeat === 'one');
      await activeBridge?.loadAndPlay(t, startPos, shouldPlay);
    } catch (e: any) {
      set({ streamError: e?.message || 'Could not start playback', playing: false, buffering: false });
    }
  };

  return {
    queue: [],
    idx: 0,
    qLoaded: false,
    playing: false,
    buffering: false,
    cur: 0,
    dur: 0,
    shuffle: false,
    repeat: 'off',
    inList: false,
    autoplay: true,
    autoBusy: false,
    ctxName: '',
    vol: 80,
    engineMode: 'iframe',
    lyr: null,
    offset: 0,
    lyricsLoading: false,
    streamError: '',
    ab: { start: null, end: null, active: false },

    initPlayerState: async () => {
      try {
        const [ctx, inl, rep, aut, volS, engS, localPos, eng2] = await Promise.all([
          AsyncStorage.getItem('vh_ctx'),
          AsyncStorage.getItem('vh_inlist'),
          AsyncStorage.getItem('vh_rep'),
          AsyncStorage.getItem('vh_auto'),
          AsyncStorage.getItem('vh_vol'),
          AsyncStorage.getItem('vh_engine'),
          AsyncStorage.getItem('vh_pos'),
          AsyncStorage.getItem('vh_engine_v2'),
        ]);
        if (ctx) set({ ctxName: ctx });
        if (inl === '1') set({ inList: true });
        if (rep === 'all' || rep === 'one') set({ repeat: rep });
        if (aut === '0') set({ autoplay: false });
        if (volS !== null) set({ vol: Number(volS) || 80 });
        // YouTube player (same as the website) is the only playback engine.
        set({ engineMode: 'iframe' });
        AsyncStorage.setItem('vh_engine', 'iframe').catch(() => {});

        const d = await endpoints.getQueue();
        const items: T[] = d.items || [];
        const i = Math.min(Math.max(0, d.idx || 0), Math.max(0, items.length - 1));
        let pos = d.pos || 0;
        if (localPos) {
          try {
            const parsed = JSON.parse(localPos);
            if (parsed && items[i] && parsed.id === items[i].id) {
              pos = parsed.t || 0;
            }
          } catch {}
        }
        set({ queue: items, idx: i, qLoaded: true, cur: pos, dur: items[i]?.duration || 0 });
        if (items[i]) {
          await activateTrack(items[i], pos > 3 ? pos : 0, false);
        }
      } catch {
        set({ qLoaded: true });
      }
    },

    setEngineMode: () => {
      set({ engineMode: 'iframe' });
    },

    setPlaying: (playing) => set({ playing }),
    setBuffering: (buffering) => set({ buffering }),
    setStreamError: (streamError) => set({ streamError }),

    setProgress: (cur, dur) => {
      const state = get();
      const t = state.queue[state.idx];
      const nextDur = dur && dur > 0 ? dur : state.dur || t?.duration || 0;
      set({ cur, dur: nextDur });
      if (!t) return;
      const { ab, playing } = state;
      if (ab.active && ab.start !== null && ab.end !== null && ab.end > ab.start && playing) {
        const boundEnd = nextDur > 0 ? Math.min(ab.end, nextDur) : ab.end;
        if (cur >= boundEnd - 0.15 && Date.now() - lastAbJump > 500) {
          lastAbJump = Date.now();
          set({ cur: ab.start });
          activeBridge?.seekTo(ab.start).catch(() => {});
          return;
        }
      }
      if (nowTrack && nowTrack.t.id === t.id) {
        if (state.playing) {
          nowTrack.played = true;
          if (cur > nowTrack.max) nowTrack.max = cur;
        }
        if (nextDur > 0) nowTrack.dur = nextDur;
      }
      const key = `${t.id}:${bumpCounter}`;
      if (cur >= 30 && state.playing && loggedHistoryKey !== key) {
        loggedHistoryKey = key;
        endpoints.history(t.id, t.title, t.artist, Math.round(nextDur || 180)).catch(() => {});
      }
    },

    savePositionNow: () => {
      const { queue, idx, cur, playing, qLoaded } = get();
      const t = queue[idx];
      if (!t || !qLoaded) return;
      const pos = Math.floor(cur);
      AsyncStorage.setItem('vh_pos', JSON.stringify({ id: t.id, t: pos, play: playing })).catch(() => {});
      if (playing) {
        endpoints.postQueuePos(pos, idx).catch(() => {});
      }
    },

    playNow: async (list, i = 0, name = '', isList = false) => {
      const st = list[i];
      if (!st) return;
      const sm = /^Search(?: "(.*)")?$/.exec(name);
      if (sm && list.length === 1 && !isList) {
        intentSession = { id: st.id, title: st.title, artist: st.artist, query: (sm[1] || '').trim(), n: 0 };
        reportEvent('search', st, { query: sm[1] || '' });
      } else {
        intentSession = null;
      }

      const prevRep = get().repeat;
      const nextRep = !isList && prevRep === 'all' ? 'off' : prevRep;
      triedAutoKey = '';
      plannedIdx = null;
      const cleanList = list.map((x) => ({ ...x, auto: false }));
      set({
        queue: cleanList,
        idx: i,
        inList: isList,
        repeat: nextRep,
        ctxName: name,
      });
      AsyncStorage.setItem('vh_ctx', name).catch(() => {});
      AsyncStorage.setItem('vh_inlist', isList ? '1' : '0').catch(() => {});
      AsyncStorage.setItem('vh_rep', nextRep).catch(() => {});
      scheduleQueuePut();
      await activateTrack(cleanList[i], 0, true);
    },

    go: async (i) => {
      const { queue } = get();
      if (i < 0 || i >= queue.length) return;
      plannedIdx = null;
      set({ idx: i });
      scheduleQueuePut();
      await activateTrack(queue[i], 0, true);
    },

    play: async () => {
      const { queue, idx } = get();
      const t = queue[idx];
      if (!t) return;
      set({ playing: true, streamError: '' });
      await activeBridge?.play();
    },

    pause: async () => {
      set({ playing: false });
      await activeBridge?.pause();
    },

    toggle: async () => {
      const { queue, idx, playing } = get();
      const t = queue[idx];
      if (!t) return;
      useAppStore.getState().tapHaptic();
      if (playing) {
        await get().pause();
      } else {
        await get().play();
      }
    },

    next: async (auto = false) => {
      const { repeat, shuffle, queue, idx, inList, autoplay, ab } = get();
      const curTrack = queue[idx];
      if (auto && ab.active && ab.start !== null && ab.end !== null && ab.end > ab.start) {
        lastAbJump = Date.now();
        await activeBridge?.seekTo(ab.start);
        await activeBridge?.play();
        set({ cur: ab.start, playing: true });
        return;
      }
      if (auto && repeat === 'one') {
        await activeBridge?.seekTo(0);
        await activeBridge?.play();
        set({ cur: 0, playing: true });
        return;
      }
      if (shuffle && queue.length > 1) {
        let n = plannedIdx !== null && plannedIdx !== idx && queue[plannedIdx] ? plannedIdx : idx;
        while (n === idx) n = Math.floor(Math.random() * queue.length);
        plannedIdx = null;
        await get().go(n);
        return;
      }
      const lastOwn = queue.reduce((a, t, k) => (t.auto ? a : k), -1);
      if (repeat === 'all' && inList && idx >= lastOwn) {
        if (queue.length === 1) {
          await activeBridge?.seekTo(0);
          await activeBridge?.play();
          set({ cur: 0, playing: true });
          return;
        }
        await get().go(0);
        return;
      }
      if (idx + 1 < queue.length) {
        await get().go(idx + 1);
        return;
      }
      if (curTrack && autoplay && (await get().fillAutoplay()) > 0) {
        await get().go(idx + 1);
      } else if (auto) {
        set({ playing: false });
      }
    },

    prev: async () => {
      const { cur, idx } = get();
      if (cur > 5 || idx === 0) {
        await activeBridge?.seekTo(0);
        set({ cur: 0 });
      } else {
        await get().go(idx - 1);
      }
    },

    seekTo: async (s) => {
      const { queue, idx, dur, ab } = get();
      if (!queue[idx]) return;
      const clamped = Math.max(0, dur ? Math.min(dur, s) : s);
      if (ab.active && ab.end !== null && clamped > ab.end + 0.5) {
        set({ ab: { ...ab, active: false } });
        useAppStore.getState().say('Section loop paused');
      }
      set({ cur: clamped });
      await activeBridge?.seekTo(clamped);
    },

    addQ: (t) => {
      const { queue, idx } = get();
      if (!queue.length) {
        get().playNow([t]);
        return;
      }
      const n = [...queue];
      let at = n.length;
      for (let k = idx + 1; k < n.length; k++) {
        if (n[k].auto) {
          at = k;
          break;
        }
      }
      n.splice(at, 0, { ...t, auto: false });
      set({ queue: n });
      scheduleQueuePut();
      if (at === idx + 1) { plannedIdx = null; activeBridge?.invalidatePreload?.(); }
      useAppStore.getState().say('Added to queue');
    },

    addNext: (t) => {
      const { queue, idx } = get();
      if (!queue.length) {
        get().playNow([t]);
        return;
      }
      const n = [...queue];
      n.splice(idx + 1, 0, { ...t, auto: false });
      set({ queue: n });
      scheduleQueuePut();
      plannedIdx = null;
      activeBridge?.invalidatePreload?.();
      useAppStore.getState().say('Plays next');
    },

    moveQ: (from, to) => {
      const { queue, idx } = get();
      if (to < 0 || to >= queue.length || from === to) return;
      const snap = { q: queue, i: idx };
      useAppStore.getState().say('Queue reordered', {
        label: 'Undo',
        fn: () => {
          set({ queue: snap.q, idx: snap.i });
          scheduleQueuePut();
          useAppStore.getState().clearToast();
        },
      });
      const n = [...queue];
      const [it] = n.splice(from, 1);
      n.splice(to, 0, { ...it, auto: false });
      const nextIdx =
        from === idx ? to : from < idx && to >= idx ? idx - 1 : from > idx && to <= idx ? idx + 1 : idx;
      set({ queue: n, idx: nextIdx });
      scheduleQueuePut();
      plannedIdx = null;
      activeBridge?.invalidatePreload?.();
    },

    removeQ: (i) => {
      const { queue, idx } = get();
      const snap = { q: queue, i: idx };
      useAppStore.getState().say('Removed from queue', {
        label: 'Undo',
        fn: () => {
          set({ queue: snap.q, idx: snap.i });
          scheduleQueuePut();
          useAppStore.getState().clearToast();
        },
      });
      const n = queue.filter((_, k) => k !== i);
      const nextIdx = Math.max(0, Math.min(i < idx ? idx - 1 : idx, Math.max(0, n.length - 1)));
      set({ queue: n, idx: nextIdx });
      scheduleQueuePut();
      plannedIdx = null;
      activeBridge?.invalidatePreload?.();
    },

    clearQ: () => {
      const { queue, idx } = get();
      const snap = { q: queue, i: idx };
      useAppStore.getState().say('Queue cleared', {
        label: 'Undo',
        fn: () => {
          set({ queue: snap.q, idx: snap.i });
          scheduleQueuePut();
          useAppStore.getState().clearToast();
        },
      });
      set({ queue: queue.filter((t, i) => i <= idx || t.auto) });
      scheduleQueuePut();
      plannedIdx = null;
      activeBridge?.invalidatePreload?.();
    },

    setShuffle: (shuffle) => {
      set({ shuffle });
      plannedIdx = null;
      activeBridge?.invalidatePreload?.();
    },

    cycleRepeat: () => {
      const { repeat, inList } = get();
      const nx: 'off' | 'all' | 'one' = repeat === 'off' ? (inList ? 'all' : 'one') : repeat === 'all' ? 'one' : 'off';
      set({ repeat: nx });
      plannedIdx = null;
      activeBridge?.invalidatePreload?.();
      activeBridge?.setRepeatOne?.(nx === 'one');
      AsyncStorage.setItem('vh_rep', nx).catch(() => {});
      useAppStore.getState().say(nx === 'all' ? 'Looping playlist' : nx === 'one' ? 'Looping this song' : 'Loop off');
    },

    setAutoplay: (on) => {
      set({ autoplay: on });
      AsyncStorage.setItem('vh_auto', on ? '1' : '0').catch(() => {});
      if (!on) {
        const { queue, idx } = get();
        set({ queue: queue.filter((t, i) => i <= idx || !t.auto) });
        scheduleQueuePut();
      } else {
        triedAutoKey = '';
        maybeTopUpAutoplay();
      }
    },

    setVol: (vol) => {
      set({ vol });
      AsyncStorage.setItem('vh_vol', String(vol)).catch(() => {});
      activeBridge?.setVolume(vol).catch(() => {});
    },

    setTemporaryVolume: (tempVol) => {
      const target = tempVol === null ? get().vol : tempVol;
      activeBridge?.setVolume(target).catch(() => {});
    },

    setOffset: (offset) => {
      set({ offset });
      const t = get().queue[get().idx];
      if (t) AsyncStorage.setItem(`vh_off_${t.id}`, String(offset)).catch(() => {});
    },

    setAb: (next, jumpIfOutside = true) => {
      const { ab, dur, cur } = get();
      const maxD = dur || Infinity;
      const start =
        next.start === undefined
          ? ab.start
          : next.start === null
          ? null
          : Math.max(0, Math.min(next.start, maxD));
      const end =
        next.end === undefined
          ? ab.end
          : next.end === null
          ? null
          : Math.max(0, Math.min(next.end, maxD));
      const valid = start !== null && end !== null && end > start;
      const active = valid ? next.active ?? true : false;
      const out: AbLoop = { start, end, active };
      set({ ab: out });
      if (active) {
        plannedIdx = null;
        activeBridge?.invalidatePreload?.();
      }
      if (active && jumpIfOutside && start !== null && end !== null && (cur < start || cur >= end)) {
        lastAbJump = Date.now();
        set({ cur: start });
        activeBridge?.seekTo(start).catch(() => {});
      }
    },

    clearAb: () => {
      lastAbJump = 0;
      set({ ab: { start: null, end: null, active: false } });
    },

    toggleAb: () => {
      const { ab, cur } = get();
      if (ab.start === null || ab.end === null || ab.end <= ab.start) return;
      const active = !ab.active;
      set({ ab: { ...ab, active } });
      if (active) {
        plannedIdx = null;
        activeBridge?.invalidatePreload?.();
        if (cur < ab.start || cur >= ab.end) {
          lastAbJump = Date.now();
          set({ cur: ab.start });
          activeBridge?.seekTo(ab.start).catch(() => {});
        }
      }
    },

    loadLyrics: async (t) => {
      set({ lyr: null, lyricsLoading: true });
      let saved: string | null = null;
      try {
        saved = await AsyncStorage.getItem(`vh_off_${t.id}`);
      } catch {}
      set({ offset: Number(saved || 0) });

      const d = await endpoints.lyrics(t);
      const currentTrack = get().queue[get().idx];
      if (!currentTrack || currentTrack.id !== t.id) return;

      if (d?.error) {
        set({ lyr: { lines: null, plain: null }, lyricsLoading: false });
      } else {
        set({ lyr: d, lyricsLoading: false });
        if (saved === null && d?.lines && d?.shift) {
          set({ offset: d.shift });
        }
      }
    },

    peekNext: () => {
      const { repeat, shuffle, queue, idx, inList, ab } = get();
      if (!queue.length || repeat === 'one' || ab.active) return null;
      if (shuffle && queue.length > 1) {
        if (plannedIdx === null || plannedIdx === idx || !queue[plannedIdx]) {
          let n = idx;
          while (n === idx) n = Math.floor(Math.random() * queue.length);
          plannedIdx = n;
        }
        return queue[plannedIdx] || null;
      }
      const lastOwn = queue.reduce((a, t, k) => (t.auto ? a : k), -1);
      if (repeat === 'all' && inList && idx >= lastOwn) {
        plannedIdx = queue.length > 1 ? 0 : null;
        return queue.length > 1 ? queue[0] : null;
      }
      if (idx + 1 < queue.length) {
        plannedIdx = idx + 1;
        return queue[idx + 1];
      }
      plannedIdx = null;
      return null;
    },

    advanceNative: (trackId) => {
      const { queue, idx } = get();
      let n = plannedIdx !== null && queue[plannedIdx]?.id === trackId ? plannedIdx : -1;
      if (n < 0) n = queue.findIndex((x, k) => k > idx && x.id === trackId);
      if (n < 0) n = queue.findIndex((x) => x.id === trackId);
      if (n < 0) return;
      plannedIdx = null;
      set({ idx: n });
      scheduleQueuePut();
      activateTrack(queue[n], 0, true, true).catch(() => {});
    },

    fillAutoplay: async () => {
      const { queue, idx } = get();
      if (fetchingAuto || !queue.length) return 0;
      fetchingAuto = true;
      set({ autoBusy: true });
      try {
        const seed = queue[Math.min(idx, queue.length - 1)];
        const d = await endpoints.recommend({
          seed,
          recent: queue.slice(Math.max(0, idx - 8), idx + 1).map((x) => ({ id: x.id, title: x.title, artist: x.artist })),
          intent:
            intentSession && intentSession.n < 10
              ? {
                  id: intentSession.id,
                  title: intentSession.title,
                  artist: intentSession.artist,
                  query: intentSession.query,
                  left: +(1 - intentSession.n / 10).toFixed(2),
                }
              : null,
          skips: recentSkips.slice(-12),
          exclude: [...queue.map((x) => x.id), ...Array.from(playedIds)],
        });
        const have = new Set(get().queue.map((x) => x.id));
        const fresh: T[] = (d.tracks || []).filter((x) => !have.has(x.id)).map((x) => ({ ...x, auto: true }));
        if (fresh.length) {
          set((s) => ({
            queue: [...s.queue, ...fresh.filter((f) => !s.queue.some((x) => x.id === f.id))],
          }));
          scheduleQueuePut();
        }
        return fresh.length;
      } catch {
        return 0;
      } finally {
        fetchingAuto = false;
        set({ autoBusy: false });
      }
    },
  };
});
