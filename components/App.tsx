'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import Icon from './Icon';
import Logo from './Logo';
import Player from './Player';
import { NowPanel, QueuePanel, LyricsPanel } from './Panels';
import { Dialog, Editor, Import, Stats, AddSongs } from './Views';
import Settings from './Settings';
import { createKeepAlive } from '@/lib/keepalive';
import { T, Lyr, api, fmt, ago, total, totalSecs, MAX_LIST } from '@/lib/types';

const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'];
const NAV = [
  { k: 'Home', label: 'Home', icon: 'home' },
  { k: 'Queue', label: 'Queue', icon: 'queue' },
  { k: 'Liked', label: 'Liked', icon: 'heart' },
  { k: 'Lists', label: 'Library', icon: 'library' },
  { k: 'Lyrics', label: 'Lyrics', icon: 'mic' },
  { k: 'Stats', label: 'Wrapped', icon: 'stats' },
  { k: 'Import', label: 'Import', icon: 'import' },
  { k: 'Settings', label: 'Settings', icon: 'gear' },
];
const TABBAR = ['Home', 'Liked', 'Lists', 'Queue'];

type Recent = { k: 't'; t: T } | { k: 'q'; q: string };
type Ctx = 'search' | 'queue' | 'liked' | 'list';
type Panel = 'now' | 'lyrics' | 'queue' | null;

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <Logo kind="mark" />
      <div><h3>{title}</h3><p>{body}</p></div>
    </div>
  );
}

const coverOf = (p: any) => p.cover || p.first_thumb || null;

export default function App({ user, onUser, onLogout }: { user: any; onUser: (u: any) => void; onLogout: () => void }) {
  const [tab, setTab] = useState('Home');
  const [q, setQ] = useState(''); const [pq, setPq] = useState(''); const [results, setResults] = useState<T[]>([]); const [busy, setBusy] = useState(false);
  const [sugg, setSugg] = useState<T[]>([]); const [sBusy, setSBusy] = useState(false); const [focus, setFocus] = useState(false); const [hi, setHi] = useState(-1);
  const [recents, setRecents] = useState<Recent[]>([]); const gmid = useRef<HTMLDivElement>(null); const sseq = useRef(0);
  const [queue, setQueue] = useState<T[]>([]); const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false); const [cur, setCur] = useState(0); const [dur, setDur] = useState(0);
  const [shuffle, setShuffle] = useState(false); const [repeat, setRepeat] = useState(false);
  const [likes, setLikes] = useState<T[]>([]); const [lists, setLists] = useState<any[]>([]); const [open, setOpen] = useState<any>(null);
  const [pick, setPick] = useState<T | null>(null); const [edit, setEdit] = useState<any>(null); const [del, setDel] = useState<any>(null); const [lm, setLm] = useState(false);
  const [menu, setMenu] = useState<{ t: T; i: number; ctx: Ctx } | null>(null); const [more, setMore] = useState(false);
  const [lyr, setLyr] = useState<Lyr>(null); const [offset, setOffsetState] = useState(0);
  const [stats, setStats] = useState<any>(null); const [range, setRange] = useState('all');
  const [toast, setToast] = useState(''); const [ready, setReady] = useState(false); const [bump, setBump] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [vol, setVol] = useState(80); const lastVol = useRef(80); const searchEl = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<Panel>('now'); const [mob, setMob] = useState(false); const [ctxName, setCtxName] = useState('');
  const [libQ, setLibQ] = useState(''); const [libS, setLibS] = useState(false); const [libF, setLibF] = useState<'' | 'lists' | 'liked'>('');
  const [autoplay, setAutoplayState] = useState(true); const [autoBusy, setAutoBusy] = useState(false); const [searched, setSearched] = useState(false);
  const resume = useRef<{ id?: string; pos: number; play: boolean } | null>(null), curRef = useRef(0), playRef = useRef(false), idxRef = useRef(0);
  const yt = useRef<any>(null), started = useRef(false), loaded = useRef(false), logged = useRef(''), nextRef = useRef<any>(null);
  const toastT = useRef<any>(null), act = useRef<any>({}), stage = useRef<HTMLDivElement>(null);
  const fetching = useRef(false), tried = useRef(''), played = useRef<Set<string>>(new Set()), seq = useRef(0);
  const qRef = useRef<T[]>([]), iRef = useRef(0);
  const want = useRef(false), keep = useRef<ReturnType<typeof createKeepAlive> | null>(null); // want = the person wants music playing
  qRef.current = queue; iRef.current = idx; curRef.current = cur; playRef.current = playing; idxRef.current = idx;
  const track = queue[idx];

  const say = (m: string) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(''), 2400); };
  const liked = (id: string) => likes.some((l) => l.id === id);
  const go_tab = (k: string) => { setTab(k); setOpen(null); setMore(false); if (k !== 'Search') { setQ(''); setPq(''); setSearched(false); } stage.current?.scrollTo({ top: 0 }); };

  const loadLists = useCallback(async () => setLists((await api('/api/playlists')).playlists || []), []);
  useEffect(() => {
    api('/api/likes').then((d) => setLikes(d.tracks || []));
    loadLists();
    api('/api/queue').then((d) => {
      const items: T[] = d.items || [], i = d.idx || 0; let pos = d.pos || 0, play = false;
      try { // this browser remembers the exact second and whether music was playing
        const l = JSON.parse(localStorage.getItem('vh_pos') || 'null');
        if (l && items[i] && l.id === items[i].id) { pos = l.t || 0; play = !!l.play; }
      } catch {}
      if (items[i]) resume.current = { id: items[i].id, pos, play };
      setQueue(items); setIdx(i); loaded.current = true;
    });
  }, [loadLists]);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 899.98px)'); const f = () => setMob(m.matches);
    f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, []);

  // music keeps playing when you switch browser tabs
  useEffect(() => {
    keep.current = createKeepAlive(() => { want.current = false; yt.current?.pauseVideo?.(); }); // headset unplugged etc.
    const back = () => setTimeout(() => { if (want.current && yt.current?.getPlayerState?.() === 2) yt.current.playVideo(); }, 250);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  // YouTube player
  useEffect(() => {
    const w: any = window;
    const init = () => {
      yt.current = new w.YT.Player('yt', {
        height: '200', width: '200', playerVars: { playsinline: 1, controls: 0, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e: any) => {
            if (e.data === 1) { want.current = true; setPlaying(true); keep.current?.start(); }
            if (e.data === 2) {
              setPlaying(false);
              if (!want.current) keep.current?.stop();
              // the browser paused the video by itself while the tab was hidden: carry on (unless the person paused it)
              else if (document.visibilityState === 'hidden') setTimeout(() => { if (want.current && yt.current?.getPlayerState?.() === 2) yt.current.playVideo(); }, 200);
            }
            if (e.data === 0) { want.current = false; keep.current?.stop(); nextRef.current?.(true); }
          },
        },
      });
    };
    if (w.YT?.Player) init();
    else { w.onYouTubeIframeAPIReady = init; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }
  }, []);
  useEffect(() => {
    if (!ready || !track) return;
    logged.current = ''; setCur(0); played.current.add(track.id);
    const rs = resume.current && resume.current.id === track.id ? resume.current : null; resume.current = null;
    if (rs) { // page was refreshed: continue from the same second
      const arg = { videoId: track.id, startSeconds: rs.pos > 3 ? rs.pos : 0 };
      setCur(arg.startSeconds);
      if (rs.play) {
        started.current = true; yt.current.loadVideoById(arg);
        setTimeout(() => { // the browser may refuse sound until you touch the page: resume on the first tap or key
          if (playRef.current) return;
          say('Tap anywhere to resume');
          const go1 = () => { yt.current?.playVideo?.(); };
          window.addEventListener('pointerdown', go1, { once: true }); window.addEventListener('keydown', go1, { once: true });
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
  useEffect(() => { document.title = track ? `${track.title} \u2022 ${track.artist}` : 'Vibe Hai'; }, [track?.id]); // eslint-disable-line
  useEffect(() => {
    const t = setInterval(() => {
      if (!yt.current?.getCurrentTime || !track) return;
      const c = yt.current.getCurrentTime() || 0; setCur(c); setDur(yt.current.getDuration() || track.duration);
      if (c >= 30 && logged.current !== track.id + bump) {
        logged.current = track.id + bump;
        api('/api/history', 'POST', { id: track.id, title: track.title, artist: track.artist, seconds: Math.round(yt.current.getDuration() || 180) });
      }
    }, 250); // 4 updates a second keeps the lyrics tight
    return () => clearInterval(t);
  }, [track?.id, bump]); // eslint-disable-line
  useEffect(() => { // remember the playing position (this browser + account)
    const save = (beacon = false) => {
      const t = qRef.current[iRef.current]; if (!t || !loaded.current || resume.current) return; // wait until the saved spot has been restored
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
    let live = true;
    try { setOffsetState(+(localStorage.getItem('vh_off_' + track.id) || 0)); } catch { setOffsetState(0); }
    api(`/api/lyrics?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&duration=${Math.round(track.duration || 0)}`)
      .then((d) => { if (live) setLyr(d?.error ? { lines: null, plain: null } : d); });
    return () => { live = false; };
  }, [track?.id]); // eslint-disable-line
  const setOffset = (v: number) => { setOffsetState(v); if (track) try { localStorage.setItem('vh_off_' + track.id, String(v)); } catch {} };

  useEffect(() => { if (tab === 'Stats') { setStats(null); api('/api/stats?range=' + range).then(setStats); } }, [tab, range]);
  useEffect(() => { try { const v = localStorage.getItem('vh_vol'); if (v !== null) setVol(+v); const c = localStorage.getItem('vh_ctx'); if (c) setCtxName(c); if (localStorage.getItem('vh_auto') === '0') setAutoplayState(false); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem('vh_ctx', ctxName); } catch {} }, [ctxName]);
  useEffect(() => { try { localStorage.setItem('vh_vol', String(vol)); } catch {} }, [vol]);
  useEffect(() => { if (ready) yt.current?.setVolume?.(vol); }, [vol, ready, track?.id, bump]);

  // results page: only loads after Enter / Go (or a tap on a suggestion row "Search for ...")
  useEffect(() => {
    const text = pq.trim();
    if (!text) { setResults([]); setBusy(false); return; }
    const my = ++seq.current; setBusy(true);
    (async () => {
      let d = await api('/api/search?q=' + encodeURIComponent(text));
      if (d.error && my === seq.current) d = await api('/api/search?q=' + encodeURIComponent(text)); // one quiet retry
      if (my !== seq.current) return;
      setBusy(false);
      if (d.error) say(d.error); else setResults(d.tracks || []);
    })();
  }, [pq]); // eslint-disable-line

  // drop-down under the search box: quick suggestions while you type
  useEffect(() => {
    const text = q.trim();
    if (!text) { setSugg([]); setSBusy(false); return; }
    const my = ++sseq.current; setSBusy(true);
    const h = setTimeout(async () => {
      const d = await api('/api/search?q=' + encodeURIComponent(text));
      if (my !== sseq.current) return;
      setSBusy(false); setSugg(d.error ? [] : (d.tracks || []).slice(0, 6));
    }, 200);
    return () => clearTimeout(h);
  }, [q]);

  // recent searches (kept in this browser)
  useEffect(() => { try { setRecents(JSON.parse(localStorage.getItem('vh_recent') || '[]')); } catch {} }, []);
  const saveRecents = (r: Recent[]) => { setRecents(r); try { localStorage.setItem('vh_recent', JSON.stringify(r)); } catch {} };
  const sameR = (a: Recent, b: Recent) => (a.k === 't' && b.k === 't' ? a.t.id === b.t.id : a.k === 'q' && b.k === 'q' && a.q.toLowerCase() === b.q.toLowerCase());
  const addRecent = (r: Recent) => saveRecents([r, ...recents.filter((x) => !sameR(x, r))].slice(0, 12));
  useEffect(() => { // close the drop-down when you click elsewhere
    const h = (e: MouseEvent) => { if (gmid.current && !gmid.current.contains(e.target as Node)) setFocus(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);

  const typeIn = (v: string) => { setQ(v); setFocus(true); setHi(-1); };
  /** Enter / Go: open the results page */
  const submit = (text = q) => {
    const t = text.trim(); if (!t) return;
    setQ(t); setPq(t); setSearched(true); setFocus(false); setHi(-1); searchEl.current?.blur();
    setTab('Search'); setOpen(null); setMore(false); stage.current?.scrollTo({ top: 0 });
    addRecent({ k: 'q', q: t });
  };
  const dropItems: Recent[] = q.trim() ? [{ k: 'q', q: q.trim() }, ...sugg.map((t) => ({ k: 't' as const, t }))] : recents;
  const pickItem = (it: Recent) => {
    if (it.k === 'q') return submit(it.q);
    addRecent(it); setFocus(false); searchEl.current?.blur();
    playNow([it.t], 0, q.trim() ? `Search "${q.trim()}"` : 'Search'); // only this song: the rest of the queue comes from your taste
  };
  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setFocus(false); searchEl.current?.blur(); }
    else if (e.key === 'ArrowDown' && dropItems.length) { e.preventDefault(); setFocus(true); setHi((h) => (h + 1) % dropItems.length); }
    else if (e.key === 'ArrowUp' && dropItems.length) { e.preventDefault(); setHi((h) => (h <= 0 ? dropItems.length - 1 : h - 1)); }
    else if (e.key === 'Enter' && hi >= 0 && dropItems[hi]) { e.preventDefault(); pickItem(dropItems[hi]); }
  };

  // autoplay: keep the whole "up next" list loaded ahead of time, so it is all there when a song ends
  const fill = useCallback(async (): Promise<number> => {
    const qq = qRef.current, i = iRef.current;
    if (fetching.current || !qq.length) return 0;
    fetching.current = true; setAutoBusy(true);
    try {
      const d = await api('/api/recommend', 'POST', {
        seed: qq[Math.min(i, qq.length - 1)], // what is playing now; the server adds your taste on top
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
  }, [queue, idx, track?.id, repeat, autoplay]); // eslint-disable-line

  const setAutoplay = (on: boolean) => {
    setAutoplayState(on); try { localStorage.setItem('vh_auto', on ? '1' : '0'); } catch {}
    if (!on) setQueue((q) => q.filter((t, i) => i <= iRef.current || !t.auto)); else tried.current = '';
  };

  // actions
  const playNow = (list: T[], i = 0, name = '') => { started.current = true; want.current = true; tried.current = ''; setQueue(list.map((t) => ({ ...t, auto: false }))); setIdx(i); setCtxName(name); setBump((b) => b + 1); };
  const go = (i: number) => { started.current = true; want.current = true; setIdx(i); setBump((b) => b + 1); };
  const addQ = (t: T) => {
    if (!queue.length) return playNow([t]);
    const n = [...queue]; let at = n.length;
    for (let k = idx + 1; k < n.length; k++) if (n[k].auto) { at = k; break; }
    n.splice(at, 0, { ...t, auto: false }); setQueue(n); say('Added to queue');
  };
  const addNext = (t: T) => { if (!queue.length) return playNow([t]); const n = [...queue]; n.splice(idx + 1, 0, { ...t, auto: false }); setQueue(n); say('Plays next'); };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= queue.length || from === to) return;
    const n = [...queue]; const [it] = n.splice(from, 1); n.splice(to, 0, { ...it, auto: false }); setQueue(n);
    setIdx(from === idx ? to : from < idx && to >= idx ? idx - 1 : from > idx && to <= idx ? idx + 1 : idx);
  };
  const removeQ = (i: number) => { const n = queue.filter((_, k) => k !== i); setQueue(n); setIdx(Math.max(0, Math.min(i < idx ? idx - 1 : idx, n.length - 1))); };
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
  const toggle = () => { if (!track) return; started.current = true; if (playing) { want.current = false; yt.current.pauseVideo(); } else { want.current = true; yt.current.playVideo(); } };
  const like = async (t: T) => {
    if (liked(t.id)) { setLikes(likes.filter((l) => l.id !== t.id)); await api('/api/likes?id=' + t.id, 'DELETE'); }
    else { setLikes([t, ...likes]); await api('/api/likes', 'POST', t); say('Added to Liked Songs'); }
  };
  const addToList = async (id: number) => {
    const d = await api(`/api/playlists/${id}/tracks`, 'POST', pick); setPick(null);
    if (d.error) return say(d.error);
    say('Added to playlist'); loadLists(); if (open?.id === id) openList(id);
  };
  const openList = async (id: number) => setOpen(await api('/api/playlists/' + id));
  const logout = async () => { await api('/api/auth/logout', 'POST'); onLogout(); };
  const mute = () => { if (vol > 0) { lastVol.current = vol; setVol(0); } else setVol(lastVol.current || 80); };
  const focusSearch = () => searchEl.current?.focus();
  const openFromLib = (id: number) => { setQ(''); setPq(''); setSearched(false); setTab('Lists'); setMore(false); stage.current?.scrollTo({ top: 0 }); openList(id); };
  const seekTo = (s: number) => { if (track) { yt.current?.seekTo(s, true); setCur(s); } };
  const onPanel = (m: 'now' | 'lyrics' | 'queue') => {
    if (mob) { if (m === 'now') setSheet(true); else go_tab(m === 'lyrics' ? 'Lyrics' : 'Queue'); return; }
    setPanel((p) => (p === m ? null : m));
  };
  const openNow = () => { if (mob) setSheet(true); else setPanel('now'); };
  const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };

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

  /* ---------- pieces ---------- */
  const renderRow = (t: T, i: number, ctx: Ctx, key: any, dated = false) => {
    const isCur = track?.id === t.id;
    const play = () => (ctx === 'search' ? playNow([t], 0, pq.trim() ? `Search "${pq.trim()}"` : 'Search') : ctx === 'liked' ? playNow(likes, i, 'Liked Songs') : playNow(open.tracks, i, open.name));
    return (
      <div key={key} className={'row' + (dated ? ' dated' : '') + (isCur ? ' cur' : '')} style={{ ['--i' as any]: Math.min(i, 14) }}>
        <button className="num" onClick={play} aria-label={`Play ${t.title}`}>
          {isCur && playing ? <span className="eq"><i /><i /><i /></span> : <><span className="n">{i + 1}</span><span className="hov"><Icon n="play" solid size={16} /></span></>}
        </button>
        <div className="tt" onClick={play}>
          <img src={t.thumb} alt="" loading="lazy" />
          <div className="info"><b>{t.title}</b><span>{t.artist}</span></div>
        </div>
        {dated && <span className="added">{ago(t.added)}</span>}
        <button className={'ib lk' + (liked(t.id) ? ' on' : '')} onClick={() => like(t)} aria-label={liked(t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'} aria-pressed={liked(t.id)}><Icon n={liked(t.id) ? 'check' : 'plus'} size={18} /></button>
        <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
        <button className="ib mo" onClick={() => setMenu({ t, i, ctx })} aria-label="More options"><Icon n="more" size={18} /></button>
      </div>
    );
  };
  const head = (dated = false) => (
    <div className={'thead' + (dated ? ' dated' : '')}><span>#</span><span>Title</span>{dated && <span>Date added</span>}<span /><span className="dcol"><Icon n="clock" size={16} /></span><span /></div>
  );

  const shown = user.display_name || user.username;
  const initial = (shown || '?')[0].toUpperCase();
  const avImg = user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined;
  const avCls = user.avatar ? ' img' : '';
  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;
  const moreActive = !TABBAR.includes(tab);
  const libLists = lists.filter((p) => !libQ.trim() || p.name.toLowerCase().includes(libQ.trim().toLowerCase()));
  const showLiked = libF !== 'lists' && (!libQ.trim() || 'liked songs'.includes(libQ.trim().toLowerCase()));
  const dockOn = !mob && !!panel;

  return (
    <div className={'app' + (dockOn ? '' : ' nodock')}>
      {/* top bar: small logo, home, live search, account */}
      <header className="gtop">
        <button className="glogo" onClick={() => go_tab('Home')} aria-label="Vibe Hai home"><img src="/logo-wordmark.png" alt="Vibe Hai" /></button>
        <div className="gmid" ref={gmid}>
          <button className={'homebtn' + (tab === 'Home' ? ' on' : '')} onClick={() => go_tab('Home')} aria-label="Home"><Icon n="home" size={24} solid={tab === 'Home'} /></button>
          <form className="sbox" onSubmit={(e) => { e.preventDefault(); submit(); }} role="search">
            <Icon n="search" size={22} />
            <input ref={searchEl} placeholder="What do you want to play?" value={q} onChange={(e) => typeIn(e.target.value)} onFocus={() => setFocus(true)} onKeyDown={onSearchKey}
              aria-label="Search" aria-expanded={focus && dropItems.length > 0} aria-controls="sdrop" enterKeyHint="search" autoComplete="off" spellCheck={false} />
            {q && <button type="button" className="ib bare" onClick={() => { typeIn(''); searchEl.current?.focus(); }} aria-label="Clear search"><Icon n="x" size={18} /></button>}
          </form>
          {focus && (dropItems.length > 0 || sBusy) && (
            <div className="sdrop" id="sdrop" role="listbox" aria-label={q.trim() ? 'Suggestions' : 'Recent searches'}>
              {!q.trim() && <h4>Recent searches</h4>}
              {dropItems.map((it, n) => (
                <div key={it.k === 't' ? 't' + it.t.id : 'q' + it.q} className={'sdrop-i' + (hi === n ? ' hi' : '')} role="option" aria-selected={hi === n} onMouseEnter={() => setHi(n)} onClick={() => pickItem(it)}>
                  {it.k === 't' ? <img src={it.t.thumb} alt="" loading="lazy" /> : <span className="sq"><Icon n="search" size={20} /></span>}
                  <div className="info">
                    {it.k === 't' ? <><b>{it.t.title}</b><span>Song &middot; {it.t.artist}</span></> : <><b>{q.trim() ? <>Search for &ldquo;{it.q}&rdquo;</> : it.q}</b><span>{q.trim() ? 'Press Enter to see all results' : 'Search'}</span></>}
                  </div>
                  {!q.trim() ? <button type="button" className="ib rm" onClick={(e) => { e.stopPropagation(); saveRecents(recents.filter((x) => !sameR(x, it))); }} aria-label="Remove from recent searches"><Icon n="x" size={16} /></button> : <span />}
                </div>
              ))}
              {q.trim() && sBusy && <p className="mute small sdrop-note">Searching...</p>}
              {!q.trim() && recents.length > 0 && <button type="button" className="sdrop-clear" onClick={() => saveRecents([])}>Clear recent searches</button>}
            </div>
          )}
        </div>
        <button className={'av' + avCls} style={avImg} onClick={() => setMore(true)} aria-label="Account and more">{!user.avatar && initial}</button>
      </header>

      {/* library */}
      <aside className="rail panel">
        <div className="lib-h">
          <button className={'lib-t' + (tab === 'Lists' && !open ? ' on' : '')} onClick={() => go_tab('Lists')}><Icon n="library" size={24} />Your Library</button>
          <button className="ib" onClick={() => setEdit({ name: '', cover: null })} aria-label="New playlist"><Icon n="plus" size={20} /></button>
        </div>
        <div className="lib-chips">
          <button className={'chip' + (libF === 'lists' ? ' on' : '')} onClick={() => setLibF(libF === 'lists' ? '' : 'lists')}>Playlists</button>
          <button className={'chip' + (libF === 'liked' ? ' on' : '')} onClick={() => setLibF(libF === 'liked' ? '' : 'liked')}>Liked</button>
        </div>
        <div className="lib-s">
          {libS
            ? <label className="lib-find"><Icon n="search" size={16} /><input autoFocus value={libQ} onChange={(e) => setLibQ(e.target.value)} onBlur={() => { if (!libQ) setLibS(false); }} placeholder="Search in Your Library" aria-label="Search in Your Library" /></label>
            : <button className="ib" onClick={() => setLibS(true)} aria-label="Search in Your Library"><Icon n="search" size={18} /></button>}
          <span className="recents">Recents <Icon n="recents" size={16} /></span>
        </div>
        <div className="lib-l">
          {showLiked && (
            <button className={'lib-i' + (tab === 'Liked' ? ' on' : '')} onClick={() => go_tab('Liked')}>
              <span className="cv liked"><Icon n="heart" solid size={20} /></span>
              <div><b>Liked Songs</b><span>Playlist &middot; {countOf(likes.length)}{likes.length ? ` \u00b7 ${total(likes)}` : ''}</span></div>
            </button>
          )}
          {libF !== 'liked' && libLists.map((p) => (
            <button key={p.id} className={'lib-i' + (tab === 'Lists' && open?.id === p.id ? ' on' : '')} onClick={() => openFromLib(p.id)}>
              <span className="cv" style={coverOf(p) ? { backgroundImage: `url("${coverOf(p)}")` } : undefined}>{!coverOf(p) && <Icon n="note" size={20} />}</span>
              <div><b>{p.name}</b><span>Playlist &middot; {countOf(p.count)}{p.secs ? ` \u00b7 ${totalSecs(p.secs)}` : ''}</span></div>
            </button>
          ))}
        </div>
      </aside>

      <main className="stage panel" ref={stage}>
        <div className="view" key={tab + (open ? open.id : '')}>
          {tab === 'Home' && <>
            <h1 className="title">{hello}</h1>
            <div className="chips">{CATS.map((c) => <button key={c} className="chip" onClick={() => submit(c + ' songs')}>{c}</button>)}</div>
            <div className="quick">
              <button onClick={() => go_tab('Liked')}><span className="cv liked"><Icon n="heart" solid size={22} /></span><b>Liked Songs</b></button>
              {lists.slice(0, 7).map((p) => (
                <button key={p.id} onClick={() => openFromLib(p.id)}>
                  <span className="cv" style={coverOf(p) ? { backgroundImage: `url("${coverOf(p)}")` } : undefined}>{!coverOf(p) && <Icon n="note" size={22} />}</span><b>{p.name}</b>
                </button>
              ))}
            </div>
            {queue.length > 0 ? (
              <section>
                <h2 className="sec">Jump back in</h2>
                <div className="cards">
                  {queue.map((t, i) => ({ t, i })).filter((x) => !x.t.auto).slice(0, 10).map(({ t, i }) => (
                    <button key={t.id + i} className="card" style={{ ['--i' as any]: i }} onClick={() => go(i)}>
                      <div className="art"><img src={t.thumb} alt="" loading="lazy" /><span className="pb"><Icon n="play" solid size={20} /></span></div>
                      <b>{t.title}</b><span>{t.artist}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <Empty title="Start with a song" body="Type in the search bar and songs appear as you type. Play one song and the queue fills itself with songs you will like." />
            )}
          </>}

          {tab === 'Search' && <>
            <div className="sec-row"><h2 className="sec">Songs</h2>{busy && <span className="mute small">Searching...</span>}</div>
            {searched && !busy && !results.length && <Empty title={`No results for "${pq.trim()}"`} body="Try the song name with the artist, the way you would say it out loud." />}
            {results.length > 0 && <>{head()}{results.map((t, i) => renderRow(t, i, 'search', t.id))}</>}
          </>}

          {tab === 'Queue' && <>
            <h1 className="title">Queue</h1>
            <QueuePanel queue={queue} idx={idx} playing={playing} loading={autoBusy} ctxName={ctxName} onGo={go} onMove={move} onRemove={removeQ} onClear={clearQ} onMore={(t: T, i: number) => setMenu({ t, i, ctx: 'queue' })} />
          </>}

          {tab === 'Liked' && <>
            <div className="hero liked-hero">
              <span className="cv liked big"><Icon n="heart" solid size={72} /></span>
              <div className="hero-t"><span className="kicker">Playlist</span><h1 className="title">Liked Songs</h1><p className="own"><span className={'av sm' + avCls} style={avImg}>{!user.avatar && initial}</span><b>{shown}</b> &middot; {countOf(likes.length)}{likes.length ? `, ${total(likes)}` : ''}</p></div>
            </div>
            <div className="action-row">
              <button className="playbig" disabled={!likes.length} onClick={() => playNow(likes, 0, 'Liked Songs')} aria-label="Play all"><Icon n="play" solid size={26} /></button>
              <button className="ib lg" disabled={!likes.length} onClick={() => { setShuffle(true); playNow(likes, Math.floor(Math.random() * likes.length), 'Liked Songs'); }} aria-label="Shuffle play"><Icon n="shuffle" size={26} /></button>
            </div>
            {!likes.length && <Empty title="No likes yet" body="Tap + on any song and it will wait for you here." />}
            {likes.length > 0 && <>{head(true)}{likes.map((t, i) => renderRow(t, i, 'liked', t.id, true))}</>}
          </>}

          {tab === 'Lists' && !open && <>
            <h1 className="title">Your Library</h1>
            <div className="bar-actions">
              <span className="mute">{lists.length} {lists.length === 1 ? 'playlist' : 'playlists'}</span>
              <button className="btn solid sm" onClick={() => setEdit({ name: '', cover: null })}><Icon n="plus" size={16} />New playlist</button>
            </div>
            {!lists.length && <Empty title="Make your first playlist" body="Give it a name and a cover. A playlist holds up to 500 songs." />}
            <div className="cards">
              <button className="card" onClick={() => go_tab('Liked')}>
                <div className="art"><span className="cv liked big"><Icon n="heart" solid size={56} /></span><span className="pb"><Icon n="play" solid size={20} /></span></div>
                <b>Liked Songs</b><span>{countOf(likes.length)}{likes.length ? ` \u00b7 ${total(likes)}` : ''}</span>
              </button>
              {lists.map((p, i) => (
                <button key={p.id} className="card" style={{ ['--i' as any]: Math.min(i, 14) }} onClick={() => openList(p.id)}>
                  <div className="art"><div className="cv big" style={coverOf(p) ? { backgroundImage: `url("${coverOf(p)}")` } : undefined}>{!coverOf(p) && <Icon n="note" size={56} />}</div><span className="pb"><Icon n="play" solid size={20} /></span></div>
                  <b>{p.name}</b><span>{countOf(p.count)}{p.secs ? ` \u00b7 ${totalSecs(p.secs)}` : ''}</span>
                </button>
              ))}
            </div>
          </>}

          {tab === 'Lists' && open && !open.error && <>
            <button className="back" onClick={() => setOpen(null)}><Icon n="up" size={16} />Your Library</button>
            <div className="hero">
              <div className="cv big" style={coverOf(open) || open.tracks[0]?.thumb ? { backgroundImage: `url("${coverOf(open) || open.tracks[0]?.thumb}")` } : undefined}>{!(coverOf(open) || open.tracks[0]?.thumb) && <Icon n="note" size={64} />}</div>
              <div className="hero-t">
                <span className="kicker">Private Playlist</span>
                <h1 className="title">{open.name}</h1>
                <p className="own"><span className={'av sm' + avCls} style={avImg}>{!user.avatar && initial}</span><b>{shown}</b> &middot; {countOf(open.tracks.length)}{open.tracks.length ? `, ${total(open.tracks)}` : ''} &middot; {open.tracks.length}/{MAX_LIST}</p>
              </div>
            </div>
            <div className="action-row">
              <button className="playbig" disabled={!open.tracks.length} onClick={() => playNow(open.tracks, 0, open.name)} aria-label="Play all"><Icon n="play" solid size={26} /></button>
              <button className="ib lg" disabled={!open.tracks.length} onClick={() => { setShuffle(true); playNow(open.tracks, Math.floor(Math.random() * open.tracks.length), open.name); }} aria-label="Shuffle play"><Icon n="shuffle" size={26} /></button>
              <button className="ib lg" onClick={() => setLm(true)} aria-label="More options"><Icon n="more" size={26} /></button>
              <span className="lview">List <Icon n="recents" size={16} /></span>
            </div>
            <div className="pills">
              <button className="pill" onClick={() => document.getElementById('add-songs')?.scrollIntoView({ behavior: 'smooth' })}><Icon n="plus" size={16} />Add</button>
              <button className="pill" onClick={() => setEdit({ id: open.id, name: open.name, cover: open.cover })}><Icon n="edit" size={16} />Name &amp; details</button>
            </div>
            {open.tracks.length > 0 && <>{head(true)}{open.tracks.map((t: T, i: number) => renderRow(t, i, 'list', t.row, true))}</>}
            {!open.tracks.length && <p className="mute pad">This playlist is empty. Search below to add songs.</p>}
            <AddSongs playlistId={open.id} full={open.tracks.length >= MAX_LIST} have={new Set(open.tracks.map((t: T) => t.id))}
              onAdd={async (t) => { const d = await api(`/api/playlists/${open.id}/tracks`, 'POST', t); if (d.error) return say(d.error); say('Added to playlist'); loadLists(); openList(open.id); }} />
          </>}

          {tab === 'Lyrics' && <>
            <h1 className="title">Lyrics</h1>
            <LyricsPanel track={track} lyr={lyr} cur={cur} offset={offset} setOffset={setOffset} onSeek={seekTo} />
          </>}

          {tab === 'Stats' && <>
            <h1 className="title">Your Wrapped</h1>
            <div className="chips">{['month', 'year', 'all'].map((r) => <button key={r} className={'chip' + (range === r ? ' on' : '')} onClick={() => setRange(r)}>{r === 'all' ? 'All time' : 'Last ' + r}</button>)}</div>
            {!stats && <p className="mute pad">Counting...</p>}
            {stats && (stats.plays
              ? <Stats stats={stats} />
              : <Empty title="No plays yet" body="A song counts after 30 seconds of listening. Play a few and come back." />)}
          </>}

          {tab === 'Settings' && <>
            <h1 className="title">Settings</h1>
            <Settings user={user} onUser={onUser} say={say} onLogout={logout} autoplay={autoplay} setAutoplay={setAutoplay} />
          </>}

          {tab === 'Import' && <>
            <h1 className="title">Import from Spotify</h1>
            <Import lists={lists} say={say} reload={loadLists} />
          </>}
        </div>
      </main>

      {dockOn && (
        <aside className="dock" aria-label={panel === 'queue' ? 'Queue' : panel === 'lyrics' ? 'Lyrics' : 'Now playing'}>
          {panel === 'now' && <NowPanel track={track} ctx={ctxName} liked={track ? liked(track.id) : false} lyr={lyr} cur={cur} dur={dur} no={idx + 1} playing={playing} offset={offset} onSeek={seekTo}
            onToggle={toggle} onPrev={prev} onNext={() => next()}
            onLike={() => track && like(track)} onMore={() => track && setMenu({ t: track, i: idx, ctx: 'search' })} onLyrics={() => setPanel('lyrics')} onClose={() => setPanel(null)} />}
          {panel === 'lyrics' && <LyricsPanel track={track} lyr={lyr} cur={cur} offset={offset} setOffset={setOffset} onSeek={seekTo} onClose={() => setPanel(null)} />}
          {panel === 'queue' && <QueuePanel queue={queue} idx={idx} playing={playing} loading={autoBusy} ctxName={ctxName} onGo={go} onMove={move} onRemove={removeQ} onClear={clearQ} onMore={(t: T, i: number) => setMenu({ t, i, ctx: 'queue' })} onClose={() => setPanel(null)} />}
        </aside>
      )}

      <Player
        track={track} no={idx + 1} playing={playing} cur={cur} dur={dur} shuffle={shuffle} repeat={repeat} liked={track ? liked(track.id) : false} vol={vol} panel={panel}
        open={sheet} onClose={() => setSheet(false)} onToggle={toggle} onPrev={prev} onNext={() => next()}
        onShuffle={() => setShuffle(!shuffle)} onRepeat={() => setRepeat(!repeat)} onLike={() => track && like(track)}
        onSeek={(f: number) => dur && seekTo(f * dur)} onSeekBy={(s: number) => seekTo(Math.max(0, Math.min(dur, cur + s)))}
        onVol={setVol} onMute={mute} onPanel={onPanel} onOpenNow={openNow} onFull={full}
        onLyrics={() => { go_tab('Lyrics'); setSheet(false); }} onQueue={() => { go_tab('Queue'); setSheet(false); }}
        onMore={() => track && setMenu({ t: track, i: idx, ctx: 'search' })}
      />

      {/* phone mini player + tab bar */}
      {track && !sheet && (
        <div className={'mini' + (playing ? ' on' : '')} onClick={() => setSheet(true)} role="button" tabIndex={0} aria-label="Open player" onKeyDown={(e) => { if (e.key === 'Enter') setSheet(true); }}>
          <i className="mini-p" style={{ width: (dur ? (cur / dur) * 100 : 0) + '%' }} />
          <span className="mini-art"><img className="mini-disc" src={track.thumb} alt="" /><i className="mini-hub" /></span>
          <div className="info"><b>{track.title}</b><span>{track.artist}</span></div>
          <button className={'mini-btn mini-like' + (liked(track.id) ? ' on' : '')} onClick={(e) => { e.stopPropagation(); like(track); }} aria-label={liked(track.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}><Icon n={liked(track.id) ? 'check' : 'plus'} size={22} /></button>
          <button className="mini-btn" onClick={(e) => { e.stopPropagation(); toggle(); }} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={24} /></button>
        </div>
      )}
      <nav className="tabbar" aria-label="Main">
        {TABBAR.map((k) => { const n = NAV.find((x) => x.k === k)!; return (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => go_tab(k)}><Icon n={n.icon} size={24} solid={tab === k && (k === 'Home' || k === 'Liked')} /><span>{n.label}</span></button>
        ); })}
        <button className={moreActive ? 'on' : ''} onClick={() => setMore(true)}><Icon n="more" size={24} /><span>More</span></button>
      </nav>

      <div id="yt" />

      {/* dialogs */}
      {menu && (
        <Dialog onClose={() => setMenu(null)} title="Song options">
          <div className="dlg-song"><img src={menu.t.thumb} alt="" /><div><b>{menu.t.title}</b><span>{menu.t.artist}</span></div></div>
          <div className="dlg-list">
            <button onClick={() => { addNext(menu.t); setMenu(null); }}><Icon n="next" size={18} />Play next</button>
            <button onClick={() => { addQ(menu.t); setMenu(null); }}><Icon n="queue" size={18} />Add to queue</button>
            <button onClick={() => { setPick(menu.t); setMenu(null); }}><Icon n="plus" size={18} />Add to playlist</button>
            <button onClick={() => { like(menu.t); setMenu(null); }}><Icon n={liked(menu.t.id) ? 'check' : 'heart'} size={18} />{liked(menu.t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</button>
            {menu.ctx === 'queue' && <>
              {menu.i > 0 && <button onClick={() => { move(menu.i, menu.i - 1); setMenu(null); }}><Icon n="up" size={18} />Move up</button>}
              {menu.i < queue.length - 1 && <button onClick={() => { move(menu.i, menu.i + 1); setMenu(null); }}><Icon n="down" size={18} />Move down</button>}
              <button onClick={() => { removeQ(menu.i); setMenu(null); }}><Icon n="trash" size={18} />Remove from queue</button>
            </>}
            {menu.ctx === 'list' && open && (
              <button onClick={async () => { await api(`/api/playlists/${open.id}/tracks?row=${menu.t.row}`, 'DELETE'); setMenu(null); openList(open.id); loadLists(); }}><Icon n="trash" size={18} />Remove from this playlist</button>
            )}
          </div>
        </Dialog>
      )}
      {pick && (
        <Dialog onClose={() => setPick(null)} title="Add to playlist">
          <h3 className="dlg-title">Add to playlist</h3>
          <div className="dlg-list">
            {lists.map((p) => <button key={p.id} disabled={p.count >= MAX_LIST} onClick={() => addToList(p.id)}><Icon n="note" size={18} />{p.name}<small>{p.count}/{MAX_LIST}</small></button>)}
          </div>
          {!lists.length && <p className="mute">You have no playlists yet.</p>}
          <div className="dlg-actions">
            <button className="btn" onClick={() => setPick(null)}>Cancel</button>
            <button className="btn solid" onClick={() => { setPick(null); setTab('Lists'); setOpen(null); setEdit({ name: '', cover: null }); }}>New playlist</button>
          </div>
        </Dialog>
      )}
      {lm && open && (
        <Dialog onClose={() => setLm(false)} title="Playlist options">
          <div className="dlg-list">
            <button onClick={() => { setLm(false); setEdit({ id: open.id, name: open.name, cover: open.cover }); }}><Icon n="edit" size={18} />Edit details</button>
            <button onClick={() => { setLm(false); setDel(open); }}><Icon n="trash" size={18} />Delete playlist</button>
          </div>
        </Dialog>
      )}
      {del && (
        <Dialog onClose={() => setDel(null)} title="Delete playlist">
          <h3 className="dlg-title">Delete {del.name}?</h3>
          <p className="mute">The playlist and its cover are removed. Your liked songs stay as they are.</p>
          <div className="dlg-actions">
            <button className="btn" onClick={() => setDel(null)}>Cancel</button>
            <button className="btn solid" onClick={async () => { await api('/api/playlists/' + del.id, 'DELETE'); setDel(null); setOpen(null); loadLists(); say('Playlist deleted'); }}>Delete playlist</button>
          </div>
        </Dialog>
      )}
      {more && (
        <Dialog onClose={() => setMore(false)} title="More">
          <div className="dlg-user"><span className={'av' + avCls} style={avImg}>{!user.avatar && initial}</span><b>{shown}</b></div>
          <div className="dlg-list">
            {NAV.filter((n) => !TABBAR.includes(n.k) && (mob || n.k !== 'Lyrics')).map((n) => <button key={n.k} onClick={() => go_tab(n.k)}><Icon n={n.icon} size={18} />{n.label}</button>)}
            <button onClick={logout}><Icon n="logout" size={18} />Log out</button>
          </div>
        </Dialog>
      )}
      {edit && <Editor init={edit} close={() => setEdit(null)} saved={() => { setEdit(null); loadLists(); if (open) openList(open.id); }} />}
      {toast && <div className="toast" role="status" key={toast}>{toast}</div>}
    </div>
  );
}