'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import ShellSkeleton from './Skeletons';
import { useDownloadManager } from './DownloadCenter';
import { createKeepAlive } from '@/lib/keepalive';
import { T, Lyr, api } from '@/lib/types';

/* Everything that must survive a page change lives here: the YouTube player, the queue,
   likes, playlists, lyrics, the toast and the global dialogs. The code is the old App.tsx
   moved as is; only navigation (tab/open) became real routes. */

export const PATH: Record<string, string> = {
  Home: '/', Search: '/search', Liked: '/liked', Lists: '/library', Queue: '/queue',
  Lyrics: '/lyrics', Stats: '/wrapped', Import: '/import', Settings: '/settings',
};
export function tabFromPath(p: string) {
  if (p === '/') return 'Home';
  if (p.startsWith('/search') || p.startsWith('/u/')) return 'Search';
  if (p.startsWith('/liked')) return 'Liked';
  if (p.startsWith('/library') || p.startsWith('/playlist')) return 'Lists';
  if (p.startsWith('/queue')) return 'Queue';
  if (p.startsWith('/lyrics')) return 'Lyrics';
  if (p.startsWith('/wrapped')) return 'Stats';
  if (p.startsWith('/import')) return 'Import';
  if (p.startsWith('/settings')) return 'Settings';
  if (p.startsWith('/more') || p.startsWith('/shortcuts') || p.startsWith('/info')) return 'More';
  return '';
}

export type Ctx = 'search' | 'queue' | 'liked' | 'list';
export type Panel = 'now' | 'lyrics' | 'queue' | null;
export type AbLoop = { start: number | null; end: number | null; active: boolean };

const AppCtx = createContext<any>(null);
export const useApp = () => useContext(AppCtx) as any;

export function useTitle(t: string) {
  useEffect(() => { document.title = t; }, [t]);
}

export default function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<any>(undefined);
  const [failed, setFailed] = useState(false); const [slow, setSlow] = useState(false); const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let dead = false; setSlow(false);
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000); const sl = setTimeout(() => !dead && setSlow(true), 3500);
    fetch('/api/auth/me', { signal: ctl.signal }).then((r) => r.json()).then((d) => {
      if (dead) return;
      setFailed(false); setSlow(false); setUser(d.user);
      if (!d.user) router.replace('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
    }).catch(() => { if (!dead) { setFailed(true); setSlow(false); } }).finally(() => { clearTimeout(to); clearTimeout(sl); });
    return () => { dead = true; clearTimeout(to); clearTimeout(sl); ctl.abort(); };
  }, [attempt]); // eslint-disable-line
  // a failed check retries by itself (2s, 4s, 8s, then every 10s) and as soon as the browser says it is back online
  useEffect(() => {
    if (user || !failed) return;
    const t = setTimeout(() => setAttempt((n) => n + 1), Math.min(10000, 2000 * 2 ** Math.min(attempt, 3)));
    const on = () => setAttempt((n) => n + 1); window.addEventListener('online', on);
    return () => { clearTimeout(t); window.removeEventListener('online', on); };
  }, [user, failed, attempt]);
  if (!user) return ( // the app frame as a skeleton while we check who you are, with a calm status when the network is slow or down
    <>
      <ShellSkeleton />
      {(failed || slow) && (
        <div className="offline reconn" role="status" aria-live="polite">
          <span className="spin" aria-hidden="true" />{failed ? 'Reconnecting… your music and library are safe.' : 'Taking longer than usual…'}
          {failed && <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry now</button>}
        </div>
      )}
    </>
  );
  return <Engine user={user} setUser={setUser}>{children}</Engine>;
}

/** Tell the server how a song went (finish / skip / part / search / like). It feeds the automatic queue; failures are ignored. */
function report(kind: 'finish' | 'skip' | 'part' | 'search' | 'like', t: T, o: { seconds?: number; prev?: string; auto?: boolean; query?: string } = {}) {
  try {
    fetch('/api/event', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, id: t.id, title: t.title, artist: t.artist, thumb: t.thumb, duration: t.duration, seconds: Math.round(o.seconds || 0), prev: o.prev || '', auto: !!o.auto, query: o.query || '' }) }).catch(() => {});
  } catch {}
}

function Engine({ user, setUser, children }: { user: any; setUser: (u: any) => void; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const tab = tabFromPath(pathname);

  const [q, setQ] = useState('');
  const [queue, setQueue] = useState<T[]>([]); const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false); const [cur, setCur] = useState(0); const [dur, setDur] = useState(0);
  const [shuffle, setShuffle] = useState(false); const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off'); const [inList, setInList] = useState(false); // inList: playing from a playlist / Liked Songs
  const [ab, setAbState] = useState<AbLoop>({ start: null, end: null, active: false });
  const [likes, setLikes] = useState<T[]>([]); const [rawLists, setLists] = useState<any[]>([]); const [open, setOpen] = useState<any>(null);
  // the playlist you have open is the freshest truth about its own cover, count and length, so the sidebar and the home tiles
  // borrow it: the small picture can never differ from the big one inside
  const lists = useMemo(() => (!open || open.error || !Array.isArray(open.tracks) ? rawLists : rawLists.map((p: any) => p.id !== open.id ? p : {
    ...p, name: open.name, cover: open.cover ?? null, first_thumb: open.tracks.find((t: any) => t.thumb)?.thumb ?? null, role: open.role, is_public: open.is_public, slug: open.slug, count: open.tracks.length,
    secs: open.tracks.reduce((a: number, t: any) => a + (t.duration || 0), 0),
  })), [rawLists, open]);
  const [pick, setPick] = useState<T | null>(null); const [edit, setEdit] = useState<any>(null); const [del, setDel] = useState<any>(null); const [lm, setLm] = useState(false);
  const [menu, setMenu] = useState<{ t: T; i: number; ctx: Ctx; x?: number; y?: number } | null>(null); const [more, setMore] = useState(false);
  const [lyr, setLyr] = useState<Lyr>(null); const [offset, setOffsetState] = useState(0);
  const [toast, setToast] = useState(''); const [toastAct, setToastAct] = useState<{ label: string; fn: () => void } | null>(null); const [ready, setReady] = useState(false); const [bump, setBump] = useState(0);
  const [vol, setVol] = useState(80); const lastVol = useRef(80); const searchEl = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<Panel>('now'); const [ctxName, setCtxName] = useState('');
  const [mob, setMob] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 899.98px)').matches : false));
  const [autoplay, setAutoplayState] = useState(true); const [autoBusy, setAutoBusy] = useState(false);
  const [qLoaded, setQLoaded] = useState(false); const [online, setOnline] = useState(true);
  const [big, setBig] = useState(false); // desktop full-screen player
  const [likesReady, setLikesReady] = useState(false); const [listsReady, setListsReady] = useState(false); // false = still loading: pages show skeletons, not "empty"

  const resume = useRef<{ id?: string; pos: number; play: boolean } | null>(null), curRef = useRef(0), durRef = useRef(0), playRef = useRef(false), idxRef = useRef(0);
  const abRef = useRef<AbLoop & { lastJump: number }>({ start: null, end: null, active: false, lastJump: 0 });
  const yt = useRef<any>(null), started = useRef(false), loaded = useRef(false), logged = useRef(''), nextRef = useRef<any>(null);
  const toastT = useRef<any>(null), act = useRef<any>({}), stage = useRef<HTMLDivElement>(null);
  const fetching = useRef(false), tried = useRef(''), played = useRef<Set<string>>(new Set());
  const qRef = useRef<T[]>([]), iRef = useRef(0);
  // listening feedback for the automatic queue: how the current song is going, what came before it, what the session started from
  const nowRef = useRef<{ t: T; prev: string; max: number; dur: number; played: boolean } | null>(null);
  const lastPlayed = useRef(''), lastAt = useRef(0);
  const intent = useRef<{ id: string; title: string; artist: string; query: string; n: number } | null>(null);
  const skips = useRef<{ id: string; title: string; artist: string }[]>([]);
  const want = useRef(false), keep = useRef<ReturnType<typeof createKeepAlive> | null>(null); // want = the person wants music playing
  // ONE tab makes the sound (like Spotify's "listening on another device"). The other tabs mirror it (song, play/pause, time)
  // and show a banner. Tabs talk over a BroadcastChannel.
  const me = useRef(Math.random().toString(36).slice(2)), bc = useRef<BroadcastChannel | null>(null);
  const remote = useRef<{ id?: string; pos: number; at: number; playing: boolean } | null>(null);
  const elseT = useRef<any>(null), elsewhereRef = useRef(false), yielding = useRef(false), owned = useRef(false); // owned = this tab is the one making sound
  const [elsewhere, setElsewhere] = useState(false); const [rst, setRst] = useState({ playing: false }); const [rcur, setRcur] = useState(0);
  const setEls = (v: boolean) => { elsewhereRef.current = v; setElsewhere(v); };
  const post = (m: any) => { try { bc.current?.postMessage({ ...m, from: me.current }); } catch {} };
  const stateMsg = (full: boolean, pl: boolean) => ({ type: 'state', id: qRef.current[iRef.current]?.id, idx: iRef.current, playing: pl, pos: curRef.current, q: full ? qRef.current : undefined });
  qRef.current = queue; iRef.current = idx; curRef.current = cur; durRef.current = dur; playRef.current = playing; idxRef.current = idx;
  abRef.current.start = ab.start; abRef.current.end = ab.end; abRef.current.active = ab.active;
  const track = queue[idx];
  const sheet = mob && pathname === '/now-playing';

  const say = useCallback((m: string, a?: { label: string; fn: () => void }) => {
    setToast(m); setToastAct(a || null); clearTimeout(toastT.current);
    toastT.current = setTimeout(() => { setToast(''); setToastAct(null); }, a ? 6000 : 2400);
  }, []);
  const dlMgr = useDownloadManager(say);
  const liked = (id: string) => likes.some((l) => l.id === id);
  const go_tab = (k: string) => { router.push(PATH[k] ?? '/'); setMore(false); };

  const loadLists = useCallback(async () => { setLists((await api('/api/playlists')).playlists || []); setListsReady(true); }, []);
  useEffect(() => {
    api('/api/likes').then((d) => { setLikes(d.tracks || []); setLikesReady(true); });
    loadLists();
    api('/api/queue').then((d) => {
      const items: T[] = d.items || [], i = d.idx || 0; let pos = d.pos || 0, play = false;
      try { // this browser remembers the exact second and whether music was playing
        const l = JSON.parse(localStorage.getItem('vh_pos') || 'null');
        if (l && items[i] && l.id === items[i].id) { pos = l.t || 0; play = !!l.play; }
      } catch {}
      if (items[i]) resume.current = { id: items[i].id, pos, play };
      setQueue(items); setIdx(i); loaded.current = true; setQLoaded(true);
    });
  }, [loadLists]);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 899.98px)'); const f = () => setMob(m.matches);
    f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, []);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine); f();
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);

  // reduce motion (setting) + soft tap feedback on phones + a tidy placeholder when a cover image fails to load
  const [reduceMotion, setReduceMotionState] = useState(false);
  useEffect(() => { try { if (localStorage.getItem('vh_motion') === '1') setReduceMotionState(true); } catch {} }, []);
  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', reduceMotion); }, [reduceMotion]);
  const setReduceMotion = (on: boolean) => { setReduceMotionState(on); try { localStorage.setItem('vh_motion', on ? '1' : '0'); } catch {} };
  const motionRef = useRef(false); motionRef.current = reduceMotion;
  useEffect(() => {
    const PH = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2A2A34"/><stop offset="1" stop-color="#15151B"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><g fill="none" stroke="#8A8A96" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M26 42V20l16-4v22"/><circle cx="22" cy="42" r="4"/><circle cx="38" cy="38" r="4"/></g></svg>');
    const bad = (e: Event) => { const t = e.target as HTMLImageElement; if (t && t.tagName === 'IMG' && !t.dataset.fb && !t.src.startsWith('data:')) { t.dataset.fb = '1'; t.src = PH; } };
    const tap = (e: PointerEvent) => { if (e.pointerType === 'touch' && !motionRef.current && (e.target as HTMLElement)?.closest?.('button,a,[role=button]')) navigator.vibrate?.(6); };
    window.addEventListener('error', bad, true); window.addEventListener('pointerdown', tap, true);
    return () => { window.removeEventListener('error', bad, true); window.removeEventListener('pointerdown', tap, true); };
  }, []);

  // back online: say so
  const wasOff = useRef(false);
  useEffect(() => { if (!online) wasOff.current = true; else if (wasOff.current) { wasOff.current = false; say('Back online'); } }, [online, say]);

  // every page change: scroll to top, close the More dialog, clear the search box when leaving search
  useEffect(() => {
    stage.current?.scrollTo({ top: 0 }); setMore(false);
    if (!pathname.startsWith('/search')) setQ('');
  }, [pathname]);

  // music keeps playing when you switch browser tabs
  useEffect(() => {
    keep.current = createKeepAlive(() => { want.current = false; yt.current?.pauseVideo?.(); }); // headset unplugged etc.
    const back = () => setTimeout(() => { if (want.current && yt.current?.getPlayerState?.() === 2) yt.current.playVideo(); }, 250);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('vh-player'); bc.current = ch;
    ch.onmessage = (ev) => {
      const m = ev.data; if (!m || m.from === me.current) return;
      if (m.type === 'state') {
        if (!m.playing && !elsewhereRef.current) return; // an idle tab ignores another tab that is merely paused
        remote.current = { id: m.id, pos: m.pos || 0, at: Date.now(), playing: !!m.playing };
        setRst({ playing: !!m.playing }); setRcur(m.pos || 0);
        clearTimeout(elseT.current);
        if (m.playing) {
          setEls(true); owned.current = false;
          elseT.current = setTimeout(() => setEls(false), 8000); // no more updates: that tab was closed
          if (want.current || playRef.current) { // this tab steps aside
            yielding.current = true; want.current = false; yt.current?.pauseVideo?.(); keep.current?.stop();
            setTimeout(() => { yielding.current = false; }, 1500);
          }
        }
        // mirror what the other tab is playing: same queue, same song
        if (Array.isArray(m.q)) { setQueue(m.q); if (typeof m.idx === 'number') setIdx(m.idx); }
        else if (m.id && m.id !== qRef.current[iRef.current]?.id) {
          const k = qRef.current.findIndex((t) => t.id === m.id);
          if (k >= 0) setIdx(k); else ch.postMessage({ type: 'need', from: me.current });
        }
      } else if (m.type === 'hello' || m.type === 'need') { if (owned.current && (playRef.current || m.type === 'need')) ch.postMessage({ ...stateMsg(true, playRef.current), from: me.current }); }
      else if (m.type === 'cmd' && owned.current) { // remote control from a mirror tab
        if (m.action === 'pause') { want.current = false; yt.current?.pauseVideo?.(); }
        else if (m.action === 'play') { want.current = true; yt.current?.playVideo?.(); }
        else if (m.action === 'next') nextRef.current?.();
        else if (m.action === 'prev') act.current.prev?.();
        else if (m.action === 'seek') yt.current?.seekTo?.(m.pos || 0, true);
      }
    };
    ch.postMessage({ type: 'hello', from: me.current }); // a newly opened tab asks: is music already playing somewhere?
    return () => { clearTimeout(elseT.current); ch.close(); bc.current = null; };
  }, []);
  useEffect(() => { // the tab that makes the sound announces every change: play / pause, new song, queue change
    if (!owned.current || yielding.current) return;
    post(stateMsg(true, playing));
  }, [playing, track?.id, queue]); // eslint-disable-line
  useEffect(() => { // ... and its position every second while playing
    if (!playing) return;
    const t = setInterval(() => { if (owned.current && !yielding.current) post(stateMsg(false, true)); }, 1000);
    return () => clearInterval(t);
  }, [playing, track?.id]); // eslint-disable-line
  useEffect(() => { // mirror tab: move the progress bar along while the other tab is playing
    if (!elsewhere || !rst.playing) return;
    const t = setInterval(() => { const r = remote.current; if (r) setRcur(r.pos + (Date.now() - r.at) / 1000); }, 250);
    return () => clearInterval(t);
  }, [elsewhere, rst.playing]);

  // YouTube player (the #yt element lives in the shell, which never unmounts)
  useEffect(() => {
    const w: any = window;
    const init = () => {
      yt.current = new w.YT.Player('yt', {
        height: '200', width: '200', playerVars: { playsinline: 1, controls: 0, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e: any) => {
            if (e.data === 1) { want.current = true; setPlaying(true); keep.current?.start(); setEls(false); clearTimeout(elseT.current); owned.current = true; post(stateMsg(true, true)); }
            if (e.data === 2) {
              setPlaying(false);
              if (!want.current) keep.current?.stop();
              // the browser paused the video by itself while the tab was hidden: carry on (unless the person paused it)
              else if (document.visibilityState === 'hidden') setTimeout(() => { if (want.current && yt.current?.getPlayerState?.() === 2) yt.current.playVideo(); }, 200);
            }
            if (e.data === 0) {
              const abNow = abRef.current;
              if (abNow.active && abNow.start !== null && abNow.end !== null && abNow.end > abNow.start) {
                abNow.lastJump = Date.now();
                want.current = true;
                yt.current?.seekTo?.(abNow.start, true);
                yt.current?.playVideo?.();
                setCur(abNow.start);
                return;
              }
              want.current = false; keep.current?.stop(); nextRef.current?.(true);
            }
          },
        },
      });
    };
    if (w.YT?.Player) init();
    else { w.onYouTubeIframeAPIReady = init; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }
  }, []);
  useEffect(() => {
    if (!ready || !track) return;
    // the song we are leaving: finished (85%+), skipped (left before 30 s) or part-listened
    const old = nowRef.current;
    if (old && old.played) {
      const d = old.dur || old.t.duration || 0, kind = d > 0 && old.max >= d * 0.85 ? 'finish' : old.max < 30 ? 'skip' : 'part';
      report(kind, old.t, { seconds: old.max, prev: old.prev, auto: !!old.t.auto });
      if (kind === 'skip' && old.t.auto) skips.current = [...skips.current.slice(-19), { id: old.t.id, title: old.t.title, artist: old.t.artist }];
      if (intent.current) intent.current.n += 1;
      lastPlayed.current = old.t.id; lastAt.current = Date.now();
    }
    if (Date.now() - lastAt.current > 30 * 60 * 1000) lastPlayed.current = ''; // a long break starts a new listening session
    nowRef.current = { t: track, prev: lastPlayed.current, max: 0, dur: track.duration || 0, played: false };
    logged.current = ''; setCur(0); played.current.add(track.id);
    const rs = resume.current && resume.current.id === track.id ? resume.current : null; resume.current = null;
    if (rs) { // page was refreshed: continue from the same second
      const arg = { videoId: track.id, startSeconds: rs.pos > 3 ? rs.pos : 0 };
      setCur(arg.startSeconds);
      if (rs.play && !elsewhereRef.current) {
        started.current = true; yt.current.loadVideoById(arg);
        setTimeout(() => { // the browser may refuse sound until you touch the page: resume on the first tap or key
          if (playRef.current) return;
          say('Tap anywhere to resume');
          const go1 = () => { yt.current?.playVideo?.(); };
          window.addEventListener('pointerdown', go1, { once: true }); window.addEventListener('keydown', go1, { once: true });
        }, 1800);
      } else yt.current.cueVideoById(arg);
    } else started.current && (!elsewhereRef.current || want.current) ? yt.current.loadVideoById(track.id) : yt.current.cueVideoById(track.id);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, artwork: [{ src: track.thumb }] });
      navigator.mediaSession.setActionHandler('play', () => { want.current = true; yt.current.playVideo(); });
      navigator.mediaSession.setActionHandler('pause', () => { want.current = false; yt.current.pauseVideo(); });
      navigator.mediaSession.setActionHandler('nexttrack', () => nextRef.current?.());
      navigator.mediaSession.setActionHandler('previoustrack', () => act.current.prev?.());
    }
  }, [track?.id, ready, bump]); // eslint-disable-line
  useEffect(() => {
    setAbState({ start: null, end: null, active: false });
    abRef.current = { start: null, end: null, active: false, lastJump: 0 };
  }, [track?.id]);
  useEffect(() => {
    const tick = () => {
      if (!yt.current?.getCurrentTime || !track) return;
      const c = yt.current.getCurrentTime() || 0;
      const d0 = yt.current.getDuration?.() || track.duration || 0;
      const abNow = abRef.current;
      if (abNow.active && abNow.start !== null && abNow.end !== null && abNow.end > abNow.start && playRef.current) {
        const boundEnd = d0 > 0 ? Math.min(abNow.end, d0) : abNow.end;
        if (c >= boundEnd - 0.08 && Date.now() - abNow.lastJump > 450) {
          abNow.lastJump = Date.now();
          yt.current.seekTo(abNow.start, true);
          setCur(abNow.start);
          return;
        }
      }
      setCur(c); setDur(d0);
      const nw = nowRef.current;
      if (nw && nw.t.id === track.id) { if (playRef.current) { nw.played = true; if (c > nw.max) nw.max = c; } const dLive = yt.current.getDuration?.() || 0; if (dLive) nw.dur = dLive; }
      if (c >= 30 && logged.current !== track.id + bump) {
        logged.current = track.id + bump;
        api('/api/history', 'POST', { id: track.id, title: track.title, artist: track.artist, seconds: Math.round(yt.current.getDuration() || 180) });
      }
    };
    const t = setInterval(tick, ab.active ? 120 : 250); // tighter interval while section loop is active
    const back = () => { if (document.visibilityState === 'visible') tick(); }; // catch up the moment the tab is visible again
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [track?.id, bump, ab.active]); // eslint-disable-line
  useEffect(() => { // remember the playing position (this browser + account)
    const save = (beacon = false) => {
      const t = qRef.current[iRef.current]; if (!t || !loaded.current || resume.current || elsewhereRef.current) return; // wait until the saved spot has been restored; a mirror tab never overwrites the real position
      const pos = Math.floor(curRef.current);
      try { localStorage.setItem('vh_pos', JSON.stringify({ id: t.id, t: pos, play: playRef.current })); } catch {}
      const body = JSON.stringify({ pos, idx: iRef.current });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/queue', new Blob([body], { type: 'application/json' }));
      else if (playRef.current && pos % 10 < 2) fetch('/api/queue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    };
    const tick = setInterval(() => save(), 2000);
    const hide = () => save(true), vis = () => { if (document.visibilityState === 'hidden') save(true); };
    window.addEventListener('pagehide', hide); document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(tick); window.removeEventListener('pagehide', hide); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => { // save queue (debounced)
    if (!loaded.current) return;
    const t = setTimeout(() => api('/api/queue', 'PUT', { items: queue, idx, pos: Math.floor(curRef.current) }), 800);
    return () => clearTimeout(t);
  }, [queue, idx]);

  // lyrics: fetched as soon as a song starts, so the panel preview is ready
  useEffect(() => {
    setLyr(null); if (!track) return;
    let live = true, saved: string | null = null;
    try { saved = localStorage.getItem('vh_off_' + track.id); } catch {}
    setOffsetState(+(saved || 0));
    api(`/api/lyrics?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&duration=${Math.round(track.duration || 0)}&id=${encodeURIComponent(track.id)}`)
      .then((d) => {
        if (!live) return;
        setLyr(d?.error ? { lines: null, plain: null } : d);
        if (saved === null && d?.lines && d?.shift) setOffsetState(d.shift); // video is longer than the song: start the words later (you can still nudge or reset)
      });
    return () => { live = false; };
  }, [track?.id]); // eslint-disable-line
  const setOffset = (v: number) => { setOffsetState(v); if (track) try { localStorage.setItem('vh_off_' + track.id, String(v)); } catch {} };

  useEffect(() => { try { const v = localStorage.getItem('vh_vol'); if (v !== null) setVol(+v); const c = localStorage.getItem('vh_ctx'); if (c) setCtxName(c); if (localStorage.getItem('vh_inlist') === '1') setInList(true); const r = localStorage.getItem('vh_rep'); if (r === 'all' || r === 'one') setRepeat(r); if (localStorage.getItem('vh_auto') === '0') setAutoplayState(false); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem('vh_ctx', ctxName); } catch {} }, [ctxName]);
  useEffect(() => { try { localStorage.setItem('vh_inlist', inList ? '1' : '0'); localStorage.setItem('vh_rep', repeat); } catch {} }, [inList, repeat]);
  useEffect(() => { try { localStorage.setItem('vh_vol', String(vol)); } catch {} }, [vol]);
  useEffect(() => { if (ready) yt.current?.setVolume?.(vol); }, [vol, ready, track?.id, bump]);

  // autoplay: keep the whole "up next" list loaded ahead of time, so it is all there when a song ends
  const fill = useCallback(async (): Promise<number> => {
    const qq = qRef.current, i = iRef.current;
    if (fetching.current || !qq.length) return 0;
    fetching.current = true; setAutoBusy(true);
    try {
      const d = await api('/api/recommend', 'POST', {
        seed: qq[Math.min(i, qq.length - 1)], // what is playing now; the server adds your taste on top
        recent: qq.slice(Math.max(0, i - 8), i + 1).map((t) => ({ id: t.id, title: t.title, artist: t.artist })),
        // a session that started from a search leans on that search; the lean fades over about 10 songs
        intent: intent.current && intent.current.n < 10 ? { id: intent.current.id, title: intent.current.title, artist: intent.current.artist, query: intent.current.query, left: +(1 - intent.current.n / 10).toFixed(2) } : null,
        skips: skips.current.slice(-12),
        exclude: [...qq.map((t) => t.id), ...Array.from(played.current)],
      });
      const have = new Set(qRef.current.map((t) => t.id));
      const fresh: T[] = (d.tracks || []).filter((t: T) => !have.has(t.id)).map((t: T) => ({ ...t, auto: true }));
      if (fresh.length) setQueue((c) => [...c, ...fresh.filter((f) => !c.some((x) => x.id === f.id))]);
      return fresh.length;
    } catch { return 0; } finally { fetching.current = false; setAutoBusy(false); }
  }, []);
  useEffect(() => {
    if (!loaded.current || !track || repeat === 'all' || !autoplay || elsewhereRef.current) return; // a mirror tab does not top up the queue
    if (queue.length - idx - 1 >= 6) return;
    const key = queue[queue.length - 1]?.id + ':' + queue.length;
    if (tried.current === key) return;
    tried.current = key;
    fill();
  }, [queue, idx, track?.id, repeat, autoplay]); // eslint-disable-line

  const setAutoplay = (on: boolean) => {
    setAutoplayState(on); try { localStorage.setItem('vh_auto', on ? '1' : '0'); } catch {}
    if (!on) setQueue((q) => q.filter((t, i) => i <= iRef.current || !t.auto)); else tried.current = '';
  };

  // actions
  const playNow = (list: T[], i = 0, name = '', isList = false) => {
    const sm = /^Search(?: "(.*)")?$/.exec(name); const st = list[i];
    if (sm && st && list.length === 1 && !isList) { intent.current = { id: st.id, title: st.title, artist: st.artist, query: (sm[1] || '').trim(), n: 0 }; report('search', st, { query: sm[1] || '' }); }
    else intent.current = null;
    setInList(isList); if (!isList) setRepeat((r) => (r === 'all' ? 'off' : r)); started.current = true; want.current = true; tried.current = ''; setQueue(list.map((t) => ({ ...t, auto: false }))); setIdx(i); setCtxName(name); setBump((b) => b + 1); };
  const go = (i: number) => { started.current = true; want.current = true; setIdx(i); setBump((b) => b + 1); };
  const addQ = (t: T) => {
    if (!queue.length) return playNow([t]);
    const n = [...queue]; let at = n.length;
    for (let k = idx + 1; k < n.length; k++) if (n[k].auto) { at = k; break; }
    n.splice(at, 0, { ...t, auto: false }); setQueue(n); say('Added to queue');
  };
  const addNext = (t: T) => { if (!queue.length) return playNow([t]); const n = [...queue]; n.splice(idx + 1, 0, { ...t, auto: false }); setQueue(n); say('Plays next'); };
  const undoQ = (msg: string) => { // remember the queue as it is now; the toast's Undo puts it back
    const snap = { q: qRef.current, i: iRef.current };
    say(msg, { label: 'Undo', fn: () => { setQueue(snap.q); setIdx(snap.i); setToast(''); setToastAct(null); } });
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= queue.length || from === to) return;
    undoQ('Queue reordered');
    const n = [...queue]; const [it] = n.splice(from, 1); n.splice(to, 0, { ...it, auto: false }); setQueue(n);
    setIdx(from === idx ? to : from < idx && to >= idx ? idx - 1 : from > idx && to <= idx ? idx + 1 : idx);
  };
  const removeQ = (i: number) => { undoQ('Removed from queue'); const n = queue.filter((_, k) => k !== i); setQueue(n); setIdx(Math.max(0, Math.min(i < idx ? idx - 1 : idx, n.length - 1))); };
  const clearQ = () => { undoQ('Queue cleared'); setQueue(queue.filter((t, i) => i <= idx || t.auto)); };
  // loop: in a playlist  off -> loop playlist -> loop this song -> off;  outside a playlist  off -> loop this song -> off
  const cycleRepeat = () => {
    const nx = repeat === 'off' ? (inList ? 'all' : 'one') : repeat === 'all' ? 'one' : 'off';
    setRepeat(nx); say(nx === 'all' ? 'Looping playlist' : nx === 'one' ? 'Looping this song' : 'Loop off');
  };
  // song options: right-click (mouse) opens a small menu at the pointer; the 3-dot button / long-press opens the dialog
  const openMenu = (t: T, i: number, ctx: Ctx, e?: any) => {
    if (e && e.type === 'contextmenu') {
      e.preventDefault(); e.stopPropagation();
      if (e.nativeEvent?.pointerType === 'touch') return setMenu({ t, i, ctx });
      return setMenu({ t, i, ctx, x: e.clientX, y: e.clientY });
    }
    setMenu({ t, i, ctx });
  };
  const next = async (auto = false) => {
    if (!auto && elsewhereRef.current && !want.current && !playRef.current) { post({ type: 'cmd', action: 'next' }); return; }
    if (auto && repeat === 'one') { want.current = true; yt.current.seekTo(0, true); yt.current.playVideo(); return; }
    if (shuffle && queue.length > 1) { let n = idx; while (n === idx) n = Math.floor(Math.random() * queue.length); return go(n); }
    const lastOwn = queue.reduce((a, t, k) => (t.auto ? a : k), -1); // loop only the playlist, not the suggested songs
    if (repeat === 'all' && inList && idx >= lastOwn) { if (queue.length === 1) { want.current = true; yt.current.seekTo(0, true); yt.current.playVideo(); return; } return go(0); }
    if (idx + 1 < queue.length) return go(idx + 1);
    if (track && autoplay && (await fill()) > 0) go(idx + 1);
  };
  nextRef.current = next;
  const prev = () => {
    if (elsewhereRef.current && !want.current && !playRef.current) { post({ type: 'cmd', action: 'prev' }); return; }
    return cur > 5 || idx === 0 ? yt.current?.seekTo(0) : go(idx - 1);
  };
  const toggle = () => {
    if (!track) return;
    if (elsewhereRef.current && !want.current && !playRef.current) { if (remote.current?.playing) { post({ type: 'cmd', action: 'pause' }); return; } return playHere(); } // mirror tab: pause the other tab, or take over
    started.current = true; if (playing) { want.current = false; yt.current.pauseVideo(); } else { want.current = true; yt.current.playVideo(); }
  };
  const playHere = () => { // take the music over from the other tab: same song, same second
    if (!track) return;
    const r = remote.current, pos = r ? r.pos + (r.playing ? (Date.now() - r.at) / 1000 : 0) : curRef.current;
    started.current = true; want.current = true; setEls(false); clearTimeout(elseT.current);
    yt.current?.loadVideoById?.({ videoId: track.id, startSeconds: pos > 3 ? pos : 0 });
  };
  const like = async (t: T) => {
    if (liked(t.id)) { setLikes(likes.filter((l) => l.id !== t.id)); await api('/api/likes?id=' + t.id, 'DELETE'); }
    else { setLikes([t, ...likes]); report('like', t); await api('/api/likes', 'POST', t); say('Added to Liked Songs'); }
  };
  const openList = useCallback(async (id: number) => setOpen(await api('/api/playlists/' + id)), []);
  const addToList = async (id: number) => {
    const d = await api(`/api/playlists/${id}/tracks`, 'POST', pick); setPick(null);
    if (d.error) return say(d.error);
    say('Added to playlist'); loadLists(); if (open?.id === id) openList(id);
  };
  const logout = async () => { await api('/api/auth/logout', 'POST'); router.replace('/login'); };
  const mute = () => { if (vol > 0) { lastVol.current = vol; setVol(0); } else setVol(lastVol.current || 80); };
  const focusSearch = () => searchEl.current?.focus();
  const openFromLib = (id: number) => router.push('/playlist/' + id);
  const seekTo = (s: number) => {
    if (abRef.current.active && abRef.current.end !== null && s > abRef.current.end + 0.5) {
      abRef.current.active = false;
      setAbState((p) => ({ ...p, active: false }));
      say('Section loop paused');
    }
    if (elsewhereRef.current && !want.current && !playRef.current) { post({ type: 'cmd', action: 'seek', pos: s }); setRcur(s); if (remote.current) remote.current = { ...remote.current, pos: s, at: Date.now() }; return; }
    if (track) { yt.current?.seekTo(s, true); setCur(s); }
  };
  const setAb = useCallback((next: Partial<AbLoop>, jumpIfOutside = true) => {
    setAbState((prev) => {
      const maxD = durRef.current || Infinity;
      const start = next.start === undefined ? prev.start : next.start === null ? null : Math.max(0, Math.min(next.start, maxD));
      const end = next.end === undefined ? prev.end : next.end === null ? null : Math.max(0, Math.min(next.end, maxD));
      const valid = start !== null && end !== null && end > start;
      const active = valid ? (next.active ?? true) : false;
      const out = { start, end, active };
      abRef.current.start = out.start; abRef.current.end = out.end; abRef.current.active = out.active;
      if (active && jumpIfOutside && start !== null && end !== null && (curRef.current < start || curRef.current >= end)) {
        abRef.current.lastJump = Date.now();
        if (elsewhereRef.current && !want.current && !playRef.current) post({ type: 'cmd', action: 'seek', pos: start });
        else { yt.current?.seekTo?.(start, true); setCur(start); }
      }
      return out;
    });
  }, []);
  const clearAb = useCallback(() => {
    abRef.current = { start: null, end: null, active: false, lastJump: 0 };
    setAbState({ start: null, end: null, active: false });
  }, []);
  const toggleAb = useCallback(() => {
    setAbState((prev) => {
      if (prev.start === null || prev.end === null || prev.end <= prev.start) return prev;
      const active = !prev.active;
      abRef.current.active = active;
      if (active && (curRef.current < prev.start || curRef.current >= prev.end)) {
        abRef.current.lastJump = Date.now();
        if (elsewhereRef.current && !want.current && !playRef.current) post({ type: 'cmd', action: 'seek', pos: prev.start });
        else { yt.current?.seekTo?.(prev.start, true); setCur(prev.start); }
      }
      return { ...prev, active };
    });
  }, []);
  const fsEl = () => { const d: any = document; return d.fullscreenElement || d.webkitFullscreenElement || null; };
  const closeBig = () => {
    setBig(false);
    try { const d: any = document; if (fsEl()) Promise.resolve((d.exitFullscreen || d.webkitExitFullscreen)?.call(d)).catch(() => {}); } catch {}
  };
  const openBig = () => { // the big player is a fixed overlay, so it still works when the browser refuses real full screen
    setBig(true);
    try { const e: any = document.documentElement; if (!fsEl()) Promise.resolve((e.requestFullscreen || e.webkitRequestFullscreen)?.call(e)).catch(() => {}); } catch {}
  };
  const openNow = () => { if (mob) router.push('/now-playing'); else openBig(); };
  const closeSheet = () => { if (window.history.length > 1) router.back(); else router.push('/'); };
  const onPanel = (m: 'now' | 'lyrics' | 'queue') => {
    if (mob) { if (m === 'now') openNow(); else go_tab(m === 'lyrics' ? 'Lyrics' : 'Queue'); return; }
    setPanel((p) => (p === m ? null : m));
  };
  const full = () => { if (big) closeBig(); else openBig(); };
  useEffect(() => { // leaving browser full screen (Esc) or pressing Esc closes the big player
    const fs = () => { if (!fsEl()) setBig(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); };
    document.addEventListener('fullscreenchange', fs); document.addEventListener('webkitfullscreenchange', fs); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('fullscreenchange', fs); document.removeEventListener('webkitfullscreenchange', fs); window.removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => { if (mob && big) closeBig(); }, [mob]); // eslint-disable-line
  const newList = () => { if (mob) router.push('/playlist/new'); else setEdit({ name: '', cover: null }); };
  const editList = (p: any) => { if (mob) router.push(`/playlist/${p.id}/edit`); else setEdit({ id: p.id, name: p.name, cover: p.cover }); };

  act.current = { toggle, prev, next, like, track, focusSearch };
  useEffect(() => { // keyboard shortcuts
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
  }, []);

  const value = {
    user, setUser, tab, pathname, q, setQ, queue, idx, track, playing: elsewhere ? rst.playing : playing, cur: elsewhere ? rcur : cur, dur, shuffle, setShuffle, repeat, setRepeat, inList, cycleRepeat, openMenu,
    ab, setAb, clearAb, toggleAb,
    likes, lists, open, setOpen, pick, setPick, edit, setEdit, del, setDel, lm, setLm, menu, setMenu, more, setMore,
    lyr, offset, setOffset, toast, toastAct, reduceMotion, setReduceMotion, vol, setVol, searchEl, panel, setPanel, ctxName, mob, autoplay, setAutoplay, autoBusy,
    big, closeBig, qLoaded, likesReady, listsReady, online, sheet, stage, say, liked, go_tab, loadLists, playNow, go, addQ, addNext, move, removeQ, clearQ, next, prev,
    toggle, like, openList, addToList, logout, mute, focusSearch, openFromLib, seekTo, openNow, closeSheet, onPanel, full, newList, editList,
    dlMgr, openDownload: dlMgr.openDownload, openPlaylistDownload: dlMgr.openPlaylistDownload, dlState: dlMgr.dlState,
  };
  return (
    <AppCtx.Provider value={value}>
      {children}
      {elsewhere && (
        <div className="elsewhere" role="status" aria-live="polite">
          {rst.playing && <span className="eq" aria-hidden="true"><i /><i /><i /></span>}
          <span>{rst.playing ? 'Playing in another tab' : 'Paused in another tab'}</span>
          {track && <button type="button" onClick={playHere}>Play here</button>}
        </div>
      )}
    </AppCtx.Provider>
  );
}