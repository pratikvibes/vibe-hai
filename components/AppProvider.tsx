'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Logo from './Logo';
import { createKeepAlive } from '@/lib/keepalive';
import { T, Lyr, api } from '@/lib/types';

export type Recent = { k: 't'; t: T } | { k: 'q'; q: string };
export type Ctx = 'search' | 'queue' | 'liked' | 'list';
export type Panel = 'now' | 'lyrics' | 'queue' | null;

export const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'];
export const NAV = [
  { k: 'Home', label: 'Home', icon: 'home', href: '/' },
  { k: 'Queue', label: 'Queue', icon: 'queue', href: '/queue' },
  { k: 'Liked', label: 'Liked', icon: 'heart', href: '/liked' },
  { k: 'Lists', label: 'Library', icon: 'library', href: '/library' },
  { k: 'Lyrics', label: 'Lyrics', icon: 'mic', href: '/lyrics' },
  { k: 'Stats', label: 'Wrapped', icon: 'stats', href: '/wrapped' },
  { k: 'Import', label: 'Import', icon: 'import', href: '/import' },
  { k: 'Settings', label: 'Settings', icon: 'gear', href: '/settings' },
];
export const TABBAR = ['Home', 'Liked', 'Lists', 'Queue'];
export const PATH: Record<string, string> = {
  Home: '/',
  Search: '/search',
  Liked: '/liked',
  Lists: '/library',
  Queue: '/queue',
  Lyrics: '/lyrics',
  Stats: '/wrapped',
  Import: '/import',
  Settings: '/settings',
};

export function tabFromPath(pathname: string): string {
  if (pathname === '/') return 'Home';
  if (pathname.startsWith('/search')) return 'Search';
  if (pathname.startsWith('/liked')) return 'Liked';
  if (pathname.startsWith('/library') || pathname.startsWith('/playlist')) return 'Lists';
  if (pathname.startsWith('/queue')) return 'Queue';
  if (pathname.startsWith('/lyrics')) return 'Lyrics';
  if (pathname.startsWith('/wrapped')) return 'Stats';
  if (pathname.startsWith('/import')) return 'Import';
  if (pathname.startsWith('/settings')) return 'Settings';
  if (pathname.startsWith('/more') || pathname.startsWith('/shortcuts')) return 'More';
  return 'Home';
}

export const coverOf = (p: any) => p?.cover || p?.first_thumb || null;

type AppContextValue = {
  user: any;
  setUser: (u: any) => void;
  tab: string;
  go_tab: (k: string) => void;
  q: string;
  setQ: (v: string) => void;
  pq: string;
  setPq: (v: string) => void;
  sugg: T[];
  sBusy: boolean;
  focus: boolean;
  setFocus: (v: boolean) => void;
  hi: number;
  setHi: React.Dispatch<React.SetStateAction<number>>;
  recents: Recent[];
  saveRecents: (r: Recent[]) => void;
  addRecent: (r: Recent) => void;
  sameR: (a: Recent, b: Recent) => boolean;
  dropItems: Recent[];
  typeIn: (v: string) => void;
  submit: (text?: string) => void;
  pickItem: (it: Recent) => void;
  onSearchKey: (e: React.KeyboardEvent) => void;
  gmid: React.RefObject<HTMLDivElement>;
  searchEl: React.RefObject<HTMLInputElement>;
  stage: React.RefObject<HTMLDivElement>;

  queue: T[];
  idx: number;
  track: T | undefined;
  playing: boolean;
  cur: number;
  dur: number;
  shuffle: boolean;
  setShuffle: React.Dispatch<React.SetStateAction<boolean>>;
  repeat: boolean;
  setRepeat: React.Dispatch<React.SetStateAction<boolean>>;
  vol: number;
  setVol: (v: number) => void;
  mute: () => void;
  panel: Panel;
  setPanel: React.Dispatch<React.SetStateAction<Panel>>;
  mob: boolean;
  ctxName: string;
  autoplay: boolean;
  setAutoplay: (on: boolean) => void;
  autoBusy: boolean;

  likes: T[];
  liked: (id: string) => boolean;
  like: (t: T) => Promise<void>;
  lists: any[];
  loadLists: () => Promise<void>;
  open: any;
  setOpen: (v: any) => void;
  openList: (id: number) => Promise<void>;
  openFromLib: (id: number) => void;
  addToList: (id: number) => Promise<void>;

  lyr: Lyr;
  offset: number;
  setOffset: (v: number) => void;

  playNow: (list: T[], i?: number, name?: string) => void;
  go: (i: number) => void;
  addQ: (t: T) => void;
  addNext: (t: T) => void;
  move: (from: number, to: number) => void;
  removeQ: (i: number) => void;
  clearQ: () => void;
  next: (auto?: boolean) => Promise<void>;
  prev: () => void;
  toggle: () => void;
  seekTo: (s: number) => void;
  onPanel: (m: 'now' | 'lyrics' | 'queue') => void;
  openNow: () => void;
  full: () => void;
  logout: () => Promise<void>;
  say: (m: string) => void;
  toast: string;

  pick: T | null;
  setPick: (v: T | null) => void;
  edit: any;
  setEdit: (v: any) => void;
  del: any;
  setDel: (v: any) => void;
  lm: boolean;
  setLm: (v: boolean) => void;
  menu: { t: T; i: number; ctx: Ctx } | null;
  setMenu: (v: { t: T; i: number; ctx: Ctx } | null) => void;
  more: boolean;
  setMore: (v: boolean) => void;
  offline: boolean;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export default function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const tab = tabFromPath(pathname);

  const [user, setUser] = useState<any>(undefined);
  const [q, setQ] = useState('');
  const [pq, setPq] = useState('');
  const [sugg, setSugg] = useState<T[]>([]);
  const [sBusy, setSBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hi, setHi] = useState(-1);
  const [recents, setRecents] = useState<Recent[]>([]);
  const gmid = useRef<HTMLDivElement>(null);
  const sseq = useRef(0);

  const [queue, setQueue] = useState<T[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [likes, setLikes] = useState<T[]>([]);
  const [lists, setLists] = useState<any[]>([]);
  const [open, setOpen] = useState<any>(null);
  const [pick, setPick] = useState<T | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [lm, setLm] = useState(false);
  const [menu, setMenu] = useState<{ t: T; i: number; ctx: Ctx } | null>(null);
  const [more, setMore] = useState(false);
  const [lyr, setLyr] = useState<Lyr>(null);
  const [offset, setOffsetState] = useState(0);
  const [toast, setToast] = useState('');
  const [ready, setReady] = useState(false);
  const [bump, setBump] = useState(0);
  const [vol, setVol] = useState(80);
  const lastVol = useRef(80);
  const searchEl = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<Panel>('now');
  const [mob, setMob] = useState(false);
  const [ctxName, setCtxName] = useState('');
  const [autoplay, setAutoplayState] = useState(true);
  const [autoBusy, setAutoBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  const resume = useRef<{ id?: string; pos: number; play: boolean } | null>(null);
  const curRef = useRef(0);
  const playRef = useRef(false);
  const idxRef = useRef(0);
  const yt = useRef<any>(null);
  const started = useRef(false);
  const loaded = useRef(false);
  const logged = useRef('');
  const nextRef = useRef<any>(null);
  const toastT = useRef<any>(null);
  const act = useRef<any>({});
  const stage = useRef<HTMLDivElement>(null);
  const fetching = useRef(false);
  const tried = useRef('');
  const played = useRef<Set<string>>(new Set());
  const qRef = useRef<T[]>([]);
  const iRef = useRef(0);
  const want = useRef(false);
  const keep = useRef<ReturnType<typeof createKeepAlive> | null>(null);

  qRef.current = queue;
  iRef.current = idx;
  curRef.current = cur;
  playRef.current = playing;
  idxRef.current = idx;
  const track = queue[idx];

  const say = useCallback((m: string) => {
    setToast(m);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(''), 2400);
  }, []);

  const liked = useCallback((id: string) => likes.some((l) => l.id === id), [likes]);
  const loadLists = useCallback(async () => setLists((await api('/api/playlists')).playlists || []), []);

  // Auth bootstrap
  useEffect(() => {
    let live = true;
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then(async (d) => {
        if (!live) return;
        if (!d.user) {
          await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
          const dest = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/';
          router.replace('/login' + (dest && dest !== '/' ? `?next=${encodeURIComponent(dest)}` : ''));
          setUser(null);
        } else {
          setUser(d.user);
        }
      })
      .catch(() => {
        if (live) setUser(null);
      });
    return () => { live = false; };
  }, [router]);

  // Initial user data once authenticated
  useEffect(() => {
    if (!user) return;
    api('/api/likes').then((d) => setLikes(d.tracks || []));
    loadLists();
    api('/api/queue').then((d) => {
      const items: T[] = d.items || [], i = d.idx || 0;
      let pos = d.pos || 0, play = false;
      try {
        const l = JSON.parse(localStorage.getItem('vh_pos') || 'null');
        if (l && items[i] && l.id === items[i].id) { pos = l.t || 0; play = !!l.play; }
      } catch {}
      if (items[i]) resume.current = { id: items[i].id, pos, play };
      setQueue(items);
      setIdx(i);
      loaded.current = true;
    });
  }, [user?.id, loadLists]); // eslint-disable-line

  useEffect(() => {
    const m = window.matchMedia('(max-width: 899.98px)');
    const f = () => setMob(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);

  // Online / offline notice
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);

  // Scroll reset + search cleanup on route changes
  useEffect(() => {
    setMore(false);
    setFocus(false);
    if (!pathname.startsWith('/search')) {
      setQ('');
      setPq('');
    }
    stage.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // Keep playing across browser tabs
  useEffect(() => {
    if (!user) return;
    keep.current = createKeepAlive(() => { want.current = false; yt.current?.pauseVideo?.(); });
    const back = () => setTimeout(() => { if (want.current && yt.current?.getPlayerState?.() === 2) yt.current.playVideo(); }, 250);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [user?.id]); // eslint-disable-line

  // YouTube player (never unmounts inside (app)/layout)
  useEffect(() => {
    if (!user) return;
    const w: any = window;
    const init = () => {
      if (yt.current || !document.getElementById('yt')) return;
      yt.current = new w.YT.Player('yt', {
        height: '200',
        width: '200',
        playerVars: { playsinline: 1, controls: 0, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e: any) => {
            if (e.data === 1) { want.current = true; setPlaying(true); keep.current?.start(); }
            if (e.data === 2) {
              setPlaying(false);
              if (!want.current) keep.current?.stop();
              else if (document.visibilityState === 'hidden') setTimeout(() => { if (want.current && yt.current?.getPlayerState?.() === 2) yt.current.playVideo(); }, 200);
            }
            if (e.data === 0) { want.current = false; keep.current?.stop(); nextRef.current?.(true); }
          },
        },
      });
    };
    if (w.YT?.Player) init();
    else {
      w.onYouTubeIframeAPIReady = init;
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(s);
      }
    }
  }, [user?.id]); // eslint-disable-line

  useEffect(() => {
    if (!ready || !track) return;
    logged.current = '';
    setCur(0);
    played.current.add(track.id);
    const rs = resume.current && resume.current.id === track.id ? resume.current : null;
    resume.current = null;
    if (rs) {
      const arg = { videoId: track.id, startSeconds: rs.pos > 3 ? rs.pos : 0 };
      setCur(arg.startSeconds);
      if (rs.play) {
        started.current = true;
        yt.current.loadVideoById(arg);
        setTimeout(() => {
          if (playRef.current) return;
          say('Tap anywhere to resume');
          const go1 = () => { yt.current?.playVideo?.(); };
          window.addEventListener('pointerdown', go1, { once: true });
          window.addEventListener('keydown', go1, { once: true });
        }, 1800);
      } else yt.current.cueVideoById(arg);
    } else started.current ? yt.current.loadVideoById(track.id) : yt.current.cueVideoById(track.id);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, artwork: [{ src: track.thumb }] });
      navigator.mediaSession.setActionHandler('play', () => { want.current = true; yt.current.playVideo(); });
      navigator.mediaSession.setActionHandler('pause', () => { want.current = false; yt.current.pauseVideo(); });
      navigator.mediaSession.setActionHandler('nexttrack', () => nextRef.current?.());
      navigator.mediaSession.setActionHandler('previoustrack', () => act.current.prev?.());
    }
  }, [track?.id, ready, bump]); // eslint-disable-line

  useEffect(() => {
    const t = setInterval(() => {
      if (!yt.current?.getCurrentTime || !track) return;
      const c = yt.current.getCurrentTime() || 0;
      setCur(c);
      setDur(yt.current.getDuration() || track.duration);
      if (c >= 30 && logged.current !== track.id + bump) {
        logged.current = track.id + bump;
        api('/api/history', 'POST', { id: track.id, title: track.title, artist: track.artist, seconds: Math.round(yt.current.getDuration() || 180) });
      }
    }, 250);
    return () => clearInterval(t);
  }, [track?.id, bump]); // eslint-disable-line

  useEffect(() => {
    if (!user) return;
    const save = (beacon = false) => {
      const t = qRef.current[iRef.current];
      if (!t || !loaded.current || resume.current) return;
      const pos = Math.floor(curRef.current);
      try { localStorage.setItem('vh_pos', JSON.stringify({ id: t.id, t: pos, play: playRef.current })); } catch {}
      const body = JSON.stringify({ pos, idx: iRef.current });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/queue', new Blob([body], { type: 'application/json' }));
      else if (playRef.current && pos % 10 < 2) fetch('/api/queue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    };
    const tick = setInterval(() => save(), 2000);
    const hide = () => save(true), vis = () => { if (document.visibilityState === 'hidden') save(true); };
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(tick); window.removeEventListener('pagehide', hide); document.removeEventListener('visibilitychange', vis); };
  }, [user?.id]); // eslint-disable-line

  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => api('/api/queue', 'PUT', { items: queue, idx, pos: Math.floor(curRef.current) }), 800);
    return () => clearTimeout(t);
  }, [queue, idx]);

  // Lyrics fetch on track change
  useEffect(() => {
    setLyr(null);
    if (!track) return;
    let live = true;
    try { setOffsetState(+(localStorage.getItem('vh_off_' + track.id) || 0)); } catch { setOffsetState(0); }
    api(`/api/lyrics?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&duration=${Math.round(track.duration || 0)}`)
      .then((d) => { if (live) setLyr(d?.error ? { lines: null, plain: null } : d); });
    return () => { live = false; };
  }, [track?.id]); // eslint-disable-line

  const setOffset = (v: number) => {
    setOffsetState(v);
    if (track) try { localStorage.setItem('vh_off_' + track.id, String(v)); } catch {}
  };

  useEffect(() => {
    try {
      const v = localStorage.getItem('vh_vol');
      if (v !== null) setVol(+v);
      const c = localStorage.getItem('vh_ctx');
      if (c) setCtxName(c);
      if (localStorage.getItem('vh_auto') === '0') setAutoplayState(false);
    } catch {}
  }, []);
  useEffect(() => { try { localStorage.setItem('vh_ctx', ctxName); } catch {} }, [ctxName]);
  useEffect(() => { try { localStorage.setItem('vh_vol', String(vol)); } catch {} }, [vol]);
  useEffect(() => { if (ready) yt.current?.setVolume?.(vol); }, [vol, ready, track?.id, bump]);

  // Live suggestions dropdown
  useEffect(() => {
    const text = q.trim();
    if (!text) { setSugg([]); setSBusy(false); return; }
    const my = ++sseq.current;
    setSBusy(true);
    const h = setTimeout(async () => {
      const d = await api('/api/search?q=' + encodeURIComponent(text));
      if (my !== sseq.current) return;
      setSBusy(false);
      setSugg(d.error ? [] : (d.tracks || []).slice(0, 6));
    }, 200);
    return () => clearTimeout(h);
  }, [q]);

  // Recent searches
  useEffect(() => { try { setRecents(JSON.parse(localStorage.getItem('vh_recent') || '[]')); } catch {} }, []);
  const saveRecents = (r: Recent[]) => { setRecents(r); try { localStorage.setItem('vh_recent', JSON.stringify(r)); } catch {} };
  const sameR = (a: Recent, b: Recent) => (a.k === 't' && b.k === 't' ? a.t.id === b.t.id : a.k === 'q' && b.k === 'q' && a.q.toLowerCase() === b.q.toLowerCase());
  const addRecent = (r: Recent) => saveRecents([r, ...recents.filter((x) => !sameR(x, r))].slice(0, 12));

  useEffect(() => {
    const h = (e: MouseEvent) => { if (gmid.current && !gmid.current.contains(e.target as Node)) setFocus(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const typeIn = (v: string) => { setQ(v); setFocus(true); setHi(-1); };
  const submit = (text = q) => {
    const t = text.trim();
    if (!t) return;
    setQ(t);
    setPq(t);
    setFocus(false);
    setHi(-1);
    searchEl.current?.blur();
    addRecent({ k: 'q', q: t });
    router.push('/search?q=' + encodeURIComponent(t));
  };

  const dropItems: Recent[] = q.trim() ? [{ k: 'q', q: q.trim() }, ...sugg.map((t) => ({ k: 't' as const, t }))] : recents;
  const pickItem = (it: Recent) => {
    if (it.k === 'q') return submit(it.q);
    addRecent(it);
    setFocus(false);
    searchEl.current?.blur();
    playNow([it.t], 0, q.trim() ? `Search "${q.trim()}"` : 'Search');
  };
  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setFocus(false); searchEl.current?.blur(); }
    else if (e.key === 'ArrowDown' && dropItems.length) { e.preventDefault(); setFocus(true); setHi((h) => (h + 1) % dropItems.length); }
    else if (e.key === 'ArrowUp' && dropItems.length) { e.preventDefault(); setHi((h) => (h <= 0 ? dropItems.length - 1 : h - 1)); }
    else if (e.key === 'Enter' && hi >= 0 && dropItems[hi]) { e.preventDefault(); pickItem(dropItems[hi]); }
  };

  // Autoplay refill
  const fill = useCallback(async (): Promise<number> => {
    const qq = qRef.current, i = iRef.current;
    if (fetching.current || !qq.length) return 0;
    fetching.current = true;
    setAutoBusy(true);
    try {
      const d = await api('/api/recommend', 'POST', {
        seed: qq[Math.min(i, qq.length - 1)],
        recent: qq.slice(Math.max(0, i - 8), i + 1).map((t) => ({ title: t.title, artist: t.artist })),
        exclude: [...qq.map((t) => t.id), ...Array.from(played.current)],
      });
      const have = new Set(qRef.current.map((t) => t.id));
      const fresh: T[] = (d.tracks || []).filter((t: T) => !have.has(t.id)).map((t: T) => ({ ...t, auto: true }));
      if (fresh.length) setQueue((c) => [...c, ...fresh.filter((f) => !c.some((x) => x.id === f.id))]);
      return fresh.length;
    } catch { return 0; } finally { fetching.current = false; setAutoBusy(false); }
  }, []);

  useEffect(() => {
    if (!loaded.current || !track || repeat || !autoplay) return;
    if (queue.length - idx - 1 >= 6) return;
    const key = queue[queue.length - 1]?.id + ':' + queue.length;
    if (tried.current === key) return;
    tried.current = key;
    fill();
  }, [queue, idx, track?.id, repeat, autoplay, fill]);

  const setAutoplay = (on: boolean) => {
    setAutoplayState(on);
    try { localStorage.setItem('vh_auto', on ? '1' : '0'); } catch {}
    if (!on) setQueue((q) => q.filter((t, i) => i <= iRef.current || !t.auto));
    else tried.current = '';
  };

  const playNow = (list: T[], i = 0, name = '') => {
    started.current = true;
    want.current = true;
    tried.current = '';
    setQueue(list.map((t) => ({ ...t, auto: false })));
    setIdx(i);
    setCtxName(name);
    setBump((b) => b + 1);
  };
  const go = (i: number) => { started.current = true; want.current = true; setIdx(i); setBump((b) => b + 1); };
  const addQ = (t: T) => {
    if (!queue.length) return playNow([t]);
    const n = [...queue];
    let at = n.length;
    for (let k = idx + 1; k < n.length; k++) if (n[k].auto) { at = k; break; }
    n.splice(at, 0, { ...t, auto: false });
    setQueue(n);
    say('Added to queue');
  };
  const addNext = (t: T) => {
    if (!queue.length) return playNow([t]);
    const n = [...queue];
    n.splice(idx + 1, 0, { ...t, auto: false });
    setQueue(n);
    say('Plays next');
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= queue.length || from === to) return;
    const n = [...queue];
    const [it] = n.splice(from, 1);
    n.splice(to, 0, { ...it, auto: false });
    setQueue(n);
    setIdx(from === idx ? to : from < idx && to >= idx ? idx - 1 : from > idx && to <= idx ? idx + 1 : idx);
  };
  const removeQ = (i: number) => {
    const n = queue.filter((_, k) => k !== i);
    setQueue(n);
    setIdx(Math.max(0, Math.min(i < idx ? idx - 1 : idx, n.length - 1)));
  };
  const clearQ = () => setQueue(queue.filter((t, i) => i <= idx || t.auto));
  const next = async (auto = false) => {
    if (auto && repeat && queue.length === 1) { yt.current.seekTo(0); yt.current.playVideo(); return; }
    if (shuffle && queue.length > 1) { let n = idx; while (n === idx) n = Math.floor(Math.random() * queue.length); return go(n); }
    if (idx + 1 < queue.length) return go(idx + 1);
    if (repeat) return go(0);
    if (track && autoplay && (await fill()) > 0) go(idx + 1);
  };
  nextRef.current = next;
  const prev = () => (cur > 5 || idx === 0 ? yt.current?.seekTo(0) : go(idx - 1));
  const toggle = () => {
    if (!track) return;
    started.current = true;
    if (playing) { want.current = false; yt.current.pauseVideo(); }
    else { want.current = true; yt.current.playVideo(); }
  };
  const like = async (t: T) => {
    if (liked(t.id)) {
      setLikes(likes.filter((l) => l.id !== t.id));
      await api('/api/likes?id=' + t.id, 'DELETE');
    } else {
      setLikes([t, ...likes]);
      await api('/api/likes', 'POST', t);
      say('Added to Liked Songs');
    }
  };
  const openList = useCallback(async (id: number) => {
    const d = await api('/api/playlists/' + id);
    setOpen(d);
  }, []);
  const addToList = async (id: number) => {
    const d = await api(`/api/playlists/${id}/tracks`, 'POST', pick);
    setPick(null);
    if (d.error) return say(d.error);
    say('Added to playlist');
    loadLists();
    if (open?.id === id) openList(id);
  };
  const logout = async () => {
    want.current = false;
    yt.current?.pauseVideo?.();
    await api('/api/auth/logout', 'POST');
    setUser(null);
    router.replace('/login');
  };
  const mute = () => { if (vol > 0) { lastVol.current = vol; setVol(0); } else setVol(lastVol.current || 80); };
  const focusSearch = () => searchEl.current?.focus();
  const go_tab = (k: string) => {
    router.push(PATH[k] ?? '/');
    setMore(false);
  };
  const openFromLib = (id: number) => {
    setMore(false);
    router.push('/playlist/' + id);
  };
  const seekTo = (s: number) => { if (track) { yt.current?.seekTo(s, true); setCur(s); } };
  const onPanel = (m: 'now' | 'lyrics' | 'queue') => {
    if (mob) {
      if (m === 'now') router.push('/now-playing');
      else router.push(m === 'lyrics' ? '/lyrics' : '/queue');
      return;
    }
    setPanel((p) => (p === m ? null : m));
  };
  const openNow = () => {
    if (mob) router.push('/now-playing');
    else setPanel('now');
  };
  const full = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  };

  act.current = { toggle, prev, next, like, track, focusSearch };
  useEffect(() => {
    if (!user) return;
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const a = act.current;
      if (e.code === 'Space') { e.preventDefault(); a.toggle(); }
      else if (e.shiftKey && e.key === 'ArrowRight') a.next();
      else if (e.shiftKey && e.key === 'ArrowLeft') a.prev();
      else if (e.key === 'l' && a.track) a.like(a.track);
      else if (e.key === '/') { e.preventDefault(); a.focusSearch(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [user?.id]); // eslint-disable-line

  if (user === undefined) {
    return (
      <div className="boot">
        <Logo kind="mark" reveal />
        <div className="boot-eq" aria-hidden="true"><i /><i /><i /></div>
      </div>
    );
  }
  if (!user) return null;

  return (
    <AppContext.Provider
      value={{
        user, setUser, tab, go_tab, q, setQ, pq, setPq, sugg, sBusy, focus, setFocus, hi, setHi,
        recents, saveRecents, addRecent, sameR, dropItems, typeIn, submit, pickItem, onSearchKey,
        gmid, searchEl, stage, queue, idx, track, playing, cur, dur, shuffle, setShuffle,
        repeat, setRepeat, vol, setVol, mute, panel, setPanel, mob, ctxName, autoplay, setAutoplay,
        autoBusy, likes, liked, like, lists, loadLists, open, setOpen, openList, openFromLib, addToList,
        lyr, offset, setOffset, playNow, go, addQ, addNext, move, removeQ, clearQ, next, prev, toggle,
        seekTo, onPanel, openNow, full, logout, say, toast, pick, setPick, edit, setEdit, del, setDel,
        lm, setLm, menu, setMenu, more, setMore, offline,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
