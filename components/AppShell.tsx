'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import Player from './Player';
import NowFull from './NowFull';
import { SkelDock, SkelDrop, SkelLib } from './Skeletons';
import { NowPanel, QueuePanel, LyricsPanel } from './Panels';
import { Dialog, Editor } from './Views';
import Bell from './Bell';
import CtxMenu from './CtxMenu';
import AbLoopDialog from './AbLoopDialog';
import { DownloadOverlays } from './DownloadCenter';
import { Avatar, type Person } from './People';
import { useApp } from './AppProvider';
import { countOf } from './Rows';
import { coverStyle, coverUrl, coverInitial } from '@/lib/cover';
import { T, api, fmtJoined, MAX_LIST } from '@/lib/types';

const NAV = [
  { k: 'Home', label: 'Home', icon: 'home', href: '/' },
  { k: 'Queue', label: 'Queue', icon: 'queue', href: '/queue' },
  { k: 'Liked', label: 'Liked', icon: 'heart', href: '/liked' },
  { k: 'Lists', label: 'Library', icon: 'library', href: '/library' },
  { k: 'Lyrics', label: 'Lyrics', icon: 'mic', href: '/lyrics' },
  { k: 'Stats', label: 'Wrapped', icon: 'stats', href: '/wrapped' },
  { k: 'Import', label: 'Import', icon: 'import', href: '/import' },
  { k: 'Settings', label: 'Settings', icon: 'gear', href: '/settings' },
];
const TABBAR = ['Home', 'Liked', 'Lists', 'Queue'];

/* thin progress bar at the top while a page opens (starts on a click on an in-app link, ends when the page has changed) */
function NavBar({ pathname }: { pathname: string }) {
  const [w, setW] = useState(0); const [on, setOn] = useState(false); const tm = useRef<any>(null); const iv = useRef<any>(null);
  const stop = () => { clearInterval(iv.current); clearTimeout(tm.current); };
  const end = () => { stop(); setW(100); tm.current = setTimeout(() => { setOn(false); setW(0); }, 260); };
  useEffect(() => { end(); }, [pathname]); // eslint-disable-line
  // The browser's own right-click menu (Back, Reload, Inspect ...) never shows inside the app. Text fields and selected text keep it so copy / paste still work.
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input,textarea,[contenteditable="true"]')) return;
      if (String(window.getSelection?.() || '').length > 0) return;
      e.preventDefault();
    };
    document.addEventListener('contextmenu', h);
    return () => document.removeEventListener('contextmenu', h);
  }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const a = (e.target as HTMLElement)?.closest?.('a[href^="/"]') as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
      const u = new URL(a.href, location.href); if (u.pathname === location.pathname && u.search === location.search) return;
      stop(); setOn(true); setW(12);
      iv.current = setInterval(() => setW((x) => (x < 88 ? x + (90 - x) * 0.12 : x)), 220);
      tm.current = setTimeout(end, 10000); // never leave it hanging
    };
    document.addEventListener('click', h, true); return () => { document.removeEventListener('click', h, true); stop(); };
  }, []);
  return <i className={'navbar' + (on ? ' on' : '')} style={{ width: w + '%' }} aria-hidden="true" />;
}

type Recent = { k: 't'; t: T } | { k: 'q'; q: string };
type DropItem = Recent | { k: 'p'; p: Person };

export default function AppShell({ children }: { children: React.ReactNode }) {
  const A = useApp();
  const router = useRouter();
  const {
    user, tab, pathname, q, setQ, queue, idx, track, playing, cur, dur, shuffle, setShuffle, repeat, setRepeat, inList, cycleRepeat, openMenu, likes, lists, open, setOpen,
    ab, setAb, clearAb, toggleAb,
    pick, setPick, edit, setEdit, del, setDel, lm, setLm, menu, setMenu, more, setMore, lyr, offset, setOffset, toast, vol, setVol, searchEl,
    panel, setPanel, ctxName, mob, autoBusy, online, sheet, stage, liked, go_tab, loadLists, playNow, go, addQ, addNext, move, removeQ, clearQ,
    next, prev, toggle, like, openList, addToList, logout, mute, seekTo, openNow, closeSheet, onPanel, full, newList, editList, say,
    dlMgr, openDownload, openPlaylistDownload, dlState,
  } = A;
  const [abOpen, setAbOpen] = useState(false);
  useEffect(() => { setAbOpen(false); }, [track?.id]);

  // search box + drop-down (state only; the results page is /search)
  const [sugg, setSugg] = useState<T[]>([]); const [peopleSugg, setPeopleSugg] = useState<Person[]>([]); const [sBusy, setSBusy] = useState(false); const [focus, setFocus] = useState(false); const [hi, setHi] = useState(-1);
  const [recents, setRecents] = useState<Recent[]>([]); const gmid = useRef<HTMLDivElement>(null); const sseq = useRef(0);
  const [lmenu, setLmenu] = useState<{ p: any; x: number; y: number } | null>(null); // right-click menu for a sidebar playlist
  const [libQ, setLibQ] = useState(''); const [libS, setLibS] = useState(false); const [libF, setLibF] = useState<'' | 'lists' | 'liked'>('');
  const swiped = useRef(false), sx = useRef(0), sy = useRef(0);

  // drop-down under the search box: quick song + @username people suggestions while you type
  useEffect(() => {
    const text = q.trim();
    if (!text) { setSugg([]); setPeopleSugg([]); setSBusy(false); return; }
    const my = ++sseq.current; setSBusy(true);
    const isHandle = text.startsWith('@');
    const h = setTimeout(async () => {
      if (isHandle) {
        const pd = await api('/api/people?q=' + encodeURIComponent(text));
        if (my !== sseq.current) return;
        setSBusy(false); setSugg([]); setPeopleSugg(pd.error ? [] : (pd.people || []).slice(0, 8));
        return;
      }
      const [sd, pd] = await Promise.all([
        api('/api/search?q=' + encodeURIComponent(text)),
        api('/api/people?q=' + encodeURIComponent(text)),
      ]);
      if (my !== sseq.current) return;
      setSBusy(false);
      setSugg(sd.error ? [] : (sd.tracks || []).slice(0, 6));
      setPeopleSugg(pd.error ? [] : (pd.people || []).slice(0, 3));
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
  useEffect(() => { setFocus(false); }, [pathname]);

  // the search page can add to / read recents through a window event (keeps one list)
  useEffect(() => {
    const h = (e: any) => { const t = e.detail; if (t?.q) addRecent({ k: 'q', q: t.q }); if (t?.clear) saveRecents([]); if (t?.remove) saveRecents(recents.filter((x) => !(x.k === 'q' && x.q === t.remove) && !(x.k === 't' && x.t.id === t.remove))); };
    window.addEventListener('vh:recent', h); return () => window.removeEventListener('vh:recent', h);
  });

  const typeIn = (v: string) => { setQ(v); setFocus(true); setHi(-1); };
  // Enter in the box: opens the results AND plays the best match (clicking "Search for ..." or a recent search only opens results)
  const playTop = async (text: string) => {
    let list: T[] = !sBusy && sugg.length && text === q.trim() ? sugg : [];
    if (!list.length) { const d = await api('/api/search?q=' + encodeURIComponent(text)); list = d.error ? [] : (d.tracks || []); }
    if (list[0]) { addRecent({ k: 't', t: list[0] }); playNow([list[0]], 0, `Search "${text}"`); } else say('No song found for that search');
  };
  const submit = (text = q, play = false) => {
    const t = text.trim(); if (!t) return;
    const isHandle = t.startsWith('@');
    setQ(t); setFocus(false); setHi(-1); searchEl.current?.blur();
    addRecent({ k: 'q', q: t });
    router.push('/search?q=' + encodeURIComponent(t));
    if (play && !isHandle) playTop(t);
  };
  const qTrim = q.trim();
  const isHandleQ = qTrim.startsWith('@');
  const dropItems: DropItem[] = qTrim
    ? isHandleQ
      ? [...peopleSugg.map((p) => ({ k: 'p' as const, p })), ...(qTrim.length > 1 ? [{ k: 'q' as const, q: qTrim }] : [])]
      : [{ k: 'q', q: qTrim }, ...sugg.map((t) => ({ k: 't' as const, t })), ...peopleSugg.map((p) => ({ k: 'p' as const, p }))]
    : recents;
  const pickItem = (it: DropItem) => {
    if (it.k === 'q') return submit(it.q);
    if (it.k === 'p') {
      setFocus(false); setHi(-1); searchEl.current?.blur();
      router.push('/u/' + encodeURIComponent(it.p.username));
      return;
    }
    addRecent(it); setFocus(false); searchEl.current?.blur();
    playNow([it.t], 0, qTrim ? `Search "${qTrim}"` : 'Search'); // only this song: the rest of the queue comes from your taste
  };
  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setFocus(false); searchEl.current?.blur(); }
    else if (e.key === 'ArrowDown' && dropItems.length) { e.preventDefault(); setFocus(true); setHi((h) => (h + 1) % dropItems.length); }
    else if (e.key === 'ArrowUp' && dropItems.length) { e.preventDefault(); setHi((h) => (h <= 0 ? dropItems.length - 1 : h - 1)); }
    else if (e.key === 'Enter' && hi >= 0 && dropItems[hi]) { e.preventDefault(); pickItem(dropItems[hi]); }
  };
  const onSearchFocus = () => { setFocus(true); if (mob && pathname !== '/search') router.push('/search'); };

  // desktop: opening /now-playing means the side panel; phone with nothing playing: back home
  useEffect(() => {
    if (pathname !== '/now-playing') return;
    if (!mob) { setPanel('now'); router.replace('/'); }
    else if (A.qLoaded && !track) router.replace('/');
  }, [pathname, mob, A.qLoaded, track]); // eslint-disable-line

  // hide the tab bar and mini player while the on-screen keyboard is open
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return;
    const f = () => document.documentElement.classList.toggle('kb', window.innerHeight - vv.height > 140);
    vv.addEventListener('resize', f); return () => vv.removeEventListener('resize', f);
  }, []);

  const shown = user.display_name || user.username;
  const initial = (shown || '?')[0].toUpperCase();
  const avImg = user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined;
  const avCls = user.avatar ? ' img' : '';
  const moreActive = !TABBAR.includes(tab);
  const libLists = lists.filter((p: any) => !libQ.trim() || p.name.toLowerCase().includes(libQ.trim().toLowerCase()));
  const showLiked = libF !== 'lists' && (!libQ.trim() || 'liked songs'.includes(libQ.trim().toLowerCase()));
  const dockOn = !mob && !!panel;
  const libLoading = !A.listsReady || !A.likesReady;
  const qBadge = queue.filter((t: T, i: number) => i > idx && !t.auto).length;
  const openSheetHref = () => router.push('/now-playing');

  const miniDown = (e: React.PointerEvent) => { swiped.current = false; sx.current = e.clientX; sy.current = e.clientY; };
  const miniUp = (e: React.PointerEvent) => {
    const dx = e.clientX - sx.current, dy = e.clientY - sy.current;
    if (dy < -40 && Math.abs(dx) < 60) { swiped.current = true; openSheetHref(); }
    else if (Math.abs(dx) > 70 && Math.abs(dy) < 50) { swiped.current = true; if (dx < 0) next(); else prev(); }
  };
  const miniClick = () => { if (swiped.current) { swiped.current = false; return; } openSheetHref(); };

  return (
    <div className={'app' + (dockOn ? '' : ' nodock') + (focus ? ' sfocus' : '') + (track && !sheet ? ' has-track' : '')}>
      <a className="skip-link" href="#main">Skip to content</a>
      {!online && <div className="offline" role="status"><Icon n="warn" size={16} />You&apos;re offline. Playing from memory; search and sync are paused.</div>}

      {/* top bar: logo, home, live search, account */}
      <header className="gtop">
        <Link className="glogo" href="/" aria-label="Vibe Hai home"><img src="/logo-wordmark.svg" alt="Vibe Hai" className="gl-big" width={160} height={40} /><img src="/logo-mark.svg" alt="" className="gl-small" aria-hidden="true" width={36} height={36} /></Link>
        <div className="gmid" ref={gmid}>
          <Link className={'homebtn' + (tab === 'Home' ? ' on' : '')} href="/" aria-label="Home" aria-current={tab === 'Home' ? 'page' : undefined}><Icon n="home" size={24} solid={tab === 'Home'} /></Link>
          <form className={'sbox' + (sBusy ? ' busy' : '')} onSubmit={(e) => { e.preventDefault(); submit(q, true); }} role="search">
            <Icon n="search" size={22} />
            <input ref={searchEl} placeholder="What do you want to play? (@ for people)" value={q} onChange={(e) => typeIn(e.target.value)} onFocus={onSearchFocus} onKeyDown={onSearchKey}
              aria-label="Search" aria-expanded={focus && dropItems.length > 0} aria-controls="sdrop" enterKeyHint="search" autoComplete="off" spellCheck={false} />
            {q && <button type="button" className="ib bare" onClick={() => { typeIn(''); searchEl.current?.focus(); }} aria-label="Clear search"><Icon n="x" size={18} /></button>}
          </form>
          {focus && <button type="button" className="sb-cancel" onClick={() => { setFocus(false); searchEl.current?.blur(); }}>Cancel</button>}
          {focus && (dropItems.length > 0 || sBusy || qTrim) && (
            <div className="sdrop" id="sdrop" role="listbox" aria-label={qTrim ? 'Suggestions' : 'Recent searches'}>
              {!qTrim && <h4>Recent searches</h4>}
              {qTrim && isHandleQ && peopleSugg.length > 0 && <h4>People</h4>}
              {dropItems.map((it, n) => (
                <div
                  key={it.k === 't' ? 't' + it.t.id : it.k === 'p' ? 'p' + it.p.id : 'q' + it.q}
                  className={'sdrop-i' + (hi === n ? ' hi' : '')}
                  role="option"
                  aria-selected={hi === n}
                  onMouseEnter={() => setHi(n)}
                  onClick={() => pickItem(it)}
                  onContextMenu={(e) => { if (it.k === 't') openMenu(it.t, -1, 'search', e); }}
                >
                  {it.k === 't'
                    ? <img src={it.t.thumb} alt="" loading="lazy" />
                    : it.k === 'p'
                      ? <Avatar u={it.p} size={48} />
                      : <span className="sq"><Icon n="search" size={20} /></span>}
                  <div className="info">
                    {it.k === 't'
                      ? <><b>{it.t.title}</b><span>Song &middot; {it.t.artist}</span></>
                      : it.k === 'p'
                        ? <><b>{it.p.display_name || it.p.username}</b><span>@{it.p.username}{it.p.me ? ' \u00b7 You' : ''}{fmtJoined(it.p.joined) ? ` \u00b7 Joined ${fmtJoined(it.p.joined)}` : (!it.p.me ? ' \u00b7 Account' : '')}</span></>
                        : <><b>{qTrim ? (isHandleQ ? <>Search people for &ldquo;{it.q}&rdquo;</> : <>Search for &ldquo;{it.q}&rdquo;</>) : it.q}</b><span>{qTrim ? (isHandleQ ? 'Open People results' : 'Press Enter to play the top match') : 'Search'}</span></>}
                  </div>
                  {!qTrim && (it.k === 'q' || it.k === 't')
                    ? <button type="button" className="ib rm" onClick={(e) => { e.stopPropagation(); saveRecents(recents.filter((x) => !sameR(x, it))); }} aria-label="Remove from recent searches"><Icon n="x" size={16} /></button>
                    : it.k === 'p'
                      ? <span className="sdrop-go" aria-hidden="true"><Icon n="right" size={16} /></span>
                      : <span />}
                </div>
              ))}
              {qTrim && sBusy && !sugg.length && !peopleSugg.length && <SkelDrop n={4} />}
              {qTrim && !sBusy && !sugg.length && !peopleSugg.length && (
                <p className="mute small sdrop-note">
                  {isHandleQ
                    ? (qTrim === '@' ? 'No accounts found yet.' : `No user found for “${qTrim}”. Check the username.`)
                    : `No matches for “${qTrim}”. Try the artist name or @username.`}
                </p>
              )}
              {!qTrim && recents.length > 0 && <button type="button" className="sdrop-clear" onClick={() => saveRecents([])}>Clear recent searches</button>}
            </div>
          )}
        </div>
        <div className="gtop-r">
          <Bell />
          {mob
            ? <Link className={'av' + avCls} style={avImg} href="/more" aria-label="Account and more">{!user.avatar && initial}</Link>
            : <button className={'av' + avCls} style={avImg} onClick={() => setMore(true)} aria-label="Account and more">{!user.avatar && initial}</button>}
        </div>
      </header>

      {/* library */}
      <aside className="rail panel" aria-label="Your Library">
        <div className="lib-h">
          <Link className={'lib-t' + (pathname === '/library' ? ' on' : '')} href="/library" aria-current={pathname === '/library' ? 'page' : undefined}><Icon n="library" size={24} /><span>Your Library</span></Link>
          <button className="ib" onClick={newList} aria-label="New playlist"><Icon n="plus" size={20} /></button>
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
          {libLoading && <SkelLib n={5} />}
          {!libLoading && showLiked && (
            <Link className={'lib-i' + (pathname === '/liked' ? ' on' : '')} href="/liked" title="Liked Songs" aria-current={pathname === '/liked' ? 'page' : undefined}
              onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setLmenu({ p: 'liked', x: e.clientX, y: e.clientY }); }}>
              <span className="cv liked"><Icon n="heart" solid size={20} /></span>
              <div><b>Liked Songs</b><span>Playlist &middot; {countOf(likes.length)}</span></div>
            </Link>
          )}
          {!libLoading && libF !== 'liked' && libLists.map((p: any) => {
            const on = pathname === '/playlist/' + p.id;
            return (
              <Link key={p.id} href={'/playlist/' + p.id} prefetch={false} title={p.name} className={'lib-i' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined}
                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setLmenu({ p, x: e.clientX, y: e.clientY }); }}>
                <span className={'cv' + (coverUrl(p) ? '' : ' gen')} style={coverStyle(p)}>{!coverUrl(p) && <i className="ini">{coverInitial(p)}</i>}</span>
                <div><b>{p.name}</b><span>{p.role === 'collab' ? 'Collab' : p.role === 'saved' ? 'Saved' : 'Playlist'} &middot; {countOf(p.count)}</span></div>
                {playing && ctxName === p.name && <span className="eq" aria-label="Playing"><i /><i /><i /></span>}
              </Link>
            );
          })}
        </div>
      </aside>

      <main className="stage panel" id="main" ref={stage}>
        <div className="view" key={pathname}>{children}</div>
      </main>

      {dockOn && (
        <aside className="dock" aria-label={panel === 'queue' ? 'Queue' : panel === 'lyrics' ? 'Lyrics' : 'Now playing'} onContextMenu={(e) => { if (track) openMenu(track, idx, 'search', e); }}>
          {!A.qLoaded && <><div className="dock-h"><h3>{panel === 'queue' ? 'Queue' : panel === 'lyrics' ? 'Lyrics' : 'Now playing'}</h3><button className="ib" onClick={() => setPanel(null)} aria-label="Close panel"><Icon n="x" size={18} /></button></div><SkelDock lyrics={panel !== 'queue'} /></>}
          {A.qLoaded && panel === 'now' && <NowPanel track={track} ctx={ctxName} liked={track ? liked(track.id) : false} lyr={lyr} cur={cur} dur={dur} no={idx + 1} playing={playing} offset={offset} onSeek={seekTo}
            onToggle={toggle} onPrev={prev} onNext={() => next()}
            onLike={() => track && like(track)} onMore={() => track && setMenu({ t: track, i: idx, ctx: 'search' })} onLyrics={() => setPanel('lyrics')} onClose={() => setPanel(null)} />}
          {A.qLoaded && panel === 'lyrics' && <LyricsPanel track={track} lyr={lyr} cur={cur} offset={offset} setOffset={setOffset} onSeek={seekTo} onClose={() => setPanel(null)} />}
          {A.qLoaded && panel === 'queue' && <QueuePanel queue={queue} idx={idx} playing={playing} loading={autoBusy} ctxName={ctxName} onGo={go} onMove={move} onRemove={removeQ} onClear={clearQ} onMore={(t: T, i: number, e?: any) => openMenu(t, i, 'queue', e)} onClose={() => setPanel(null)} />}
        </aside>
      )}

      <Player
        loading={!A.qLoaded} track={track} no={idx + 1} playing={playing} cur={cur} dur={dur} shuffle={shuffle} repeat={repeat} ab={ab} liked={track ? liked(track.id) : false} vol={vol} panel={panel}
        open={sheet} onClose={closeSheet} onToggle={toggle} onPrev={prev} onNext={() => next()}
        onShuffle={() => setShuffle(!shuffle)} onRepeat={cycleRepeat} onAbOpen={() => track && setAbOpen(true)} onLike={() => track && like(track)}
        onSeek={(f: number) => dur && seekTo(f * dur)} onSeekBy={(s: number) => seekTo(Math.max(0, Math.min(dur, cur + s)))}
        onVol={setVol} onMute={mute} onPanel={onPanel} onOpenNow={openNow} onFull={full}
        onLyrics={() => go_tab('Lyrics')} onQueue={() => go_tab('Queue')}
        dlState={track ? dlState(track.id) : null} onDownload={() => track && openDownload(track)}
        onMore={() => track && setMenu({ t: track, i: idx, ctx: 'search' })} onCtx={(e: any) => track && openMenu(track, idx, 'search', e)}
      />

      {/* phone mini player + tab bar */}
      {track && !sheet && (
        <div className={'mini' + (playing ? ' on' : '')} onClick={miniClick} onPointerDown={miniDown} onPointerUp={miniUp} role="button" tabIndex={0} aria-label="Open player" onKeyDown={(e) => { if (e.key === 'Enter') openSheetHref(); }}>
          <i className="mini-p" style={{ width: (dur ? (cur / dur) * 100 : 0) + '%' }} />
          <span className="mini-art"><img className="mini-disc" src={track.thumb} alt="" /><i className="mini-hub" /></span>
          <div className="info"><b>{track.title}</b><span>{track.artist}</span></div>
          <button className={'mini-btn mini-like' + (liked(track.id) ? ' on' : '')} onClick={(e) => { e.stopPropagation(); like(track); }} aria-label={liked(track.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}><Icon n={liked(track.id) ? 'check' : 'plus'} size={22} /></button>
          <button className="mini-btn mini-play" onClick={(e) => { e.stopPropagation(); toggle(); }} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} solid size={22} /></button>
        </div>
      )}
      <nav className="tabbar" aria-label="Main">
        {TABBAR.map((k) => { const n = NAV.find((x) => x.k === k)!; const on = tab === k; return (
          <Link key={k} href={n.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
            <span className="ti"><Icon n={n.icon} size={24} solid={on && (k === 'Home' || k === 'Liked')} />{k === 'Queue' && qBadge > 0 && <em className="badge" aria-label={`${qBadge} queued`}>{qBadge > 99 ? '99+' : qBadge}</em>}</span>
            <span>{n.label}</span>
          </Link>
        ); })}
        <Link href="/more" className={moreActive ? 'on' : ''} aria-current={moreActive ? 'page' : undefined}><span className="ti"><Icon n="more" size={24} /></span><span>More</span></Link>
      </nav>

      {A.big && !mob && track && (
        <div style={{ display: 'contents' }} onContextMenu={(e) => openMenu(track, idx, 'search', e)}>
        <NowFull track={track} playing={playing} cur={cur} dur={dur} ab={ab} abOpen={abOpen} lyr={lyr} offset={offset} onClose={A.closeBig} onLyricSeek={seekTo} onSeek={seekTo} onToggle={toggle} onPrev={prev} onNext={() => next()} onAbOpen={() => setAbOpen(true)} dlState={dlState(track.id)} onDownload={() => openDownload(track)} />
        </div>
      )}

      {/* wrapper: YouTube replaces #yt with an iframe; React must only ever see this stable wrapper */}
      <div className="yt-host" aria-hidden="true"><div id="yt" /></div>

      {/* dialogs */}
      {menu && menu.x === undefined && (
        <Dialog onClose={() => setMenu(null)} title="Song options">
          <div className="dlg-song"><img src={menu.t.thumb} alt="" /><div><b>{menu.t.title}</b><span>{menu.t.artist}</span></div></div>
          <div className="dlg-list">
            <button onClick={() => { addNext(menu.t); setMenu(null); }}><Icon n="next" size={18} />Play next</button>
            <button onClick={() => { addQ(menu.t); setMenu(null); }}><Icon n="queue" size={18} />Add to queue</button>
            <button onClick={() => { setPick(menu.t); setMenu(null); }}><Icon n="plus" size={18} />Add to playlist</button>
            <button onClick={() => { like(menu.t); setMenu(null); }}><Icon n={liked(menu.t.id) ? 'check' : 'heart'} size={18} />{liked(menu.t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</button>
            <button onClick={() => { openDownload(menu.t); setMenu(null); }}><Icon n="mp3" size={18} />Download MP3</button>
            {menu.ctx === 'queue' && <>
              {menu.i > 0 && <button onClick={() => { move(menu.i, menu.i - 1); setMenu(null); }}><Icon n="up" size={18} />Move up</button>}
              {menu.i < queue.length - 1 && <button onClick={() => { move(menu.i, menu.i + 1); setMenu(null); }}><Icon n="down" size={18} />Move down</button>}
              <button className="danger" onClick={() => { removeQ(menu.i); setMenu(null); }}><Icon n="trash" size={18} />Remove from queue</button>
            </>}
            {menu.ctx === 'list' && open && (open.role === 'owner' || open.role === 'collab') && (
              <button className="danger" onClick={async () => { await api(`/api/playlists/${open.id}/tracks?row=${menu.t.row}`, 'DELETE'); setMenu(null); openList(open.id); loadLists(); }}><Icon n="trash" size={18} />Remove from this playlist</button>
            )}
          </div>
        </Dialog>
      )}
      {menu && menu.x !== undefined && menu.y !== undefined && (
        <CtxMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <div className="dlg-song ctx-song"><img src={menu.t.thumb} alt="" /><div><b>{menu.t.title}</b><span>{menu.t.artist}</span></div></div>
          <div className="dlg-list">
            <button onClick={() => { if (menu.ctx === 'queue' && menu.i >= 0) go(menu.i); else playNow([menu.t], 0, menu.ctx === 'search' ? 'Search' : ctxName); setMenu(null); }}><Icon n="play" solid size={18} />Play</button>
            <button onClick={() => { addNext(menu.t); setMenu(null); }}><Icon n="next" size={18} />Play next</button>
            <button onClick={() => { addQ(menu.t); setMenu(null); }}><Icon n="queue" size={18} />Add to queue</button>
            <button onClick={() => { setPick(menu.t); setMenu(null); }}><Icon n="plus" size={18} />Add to playlist</button>
            <button onClick={() => { like(menu.t); setMenu(null); }}><Icon n={liked(menu.t.id) ? 'check' : 'heart'} size={18} />{liked(menu.t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</button>
            <button onClick={() => { openDownload(menu.t); setMenu(null); }}><Icon n="mp3" size={18} />Download MP3</button>
            {menu.ctx === 'queue' && <>
              {menu.i > 0 && <button onClick={() => { move(menu.i, menu.i - 1); setMenu(null); }}><Icon n="up" size={18} />Move up</button>}
              {menu.i < queue.length - 1 && <button onClick={() => { move(menu.i, menu.i + 1); setMenu(null); }}><Icon n="down" size={18} />Move down</button>}
              <button className="danger" onClick={() => { removeQ(menu.i); setMenu(null); }}><Icon n="trash" size={18} />Remove from queue</button>
            </>}
            {menu.ctx === 'list' && open && (open.role === 'owner' || open.role === 'collab') && (
              <button className="danger" onClick={async () => { await api(`/api/playlists/${open.id}/tracks?row=${menu.t.row}`, 'DELETE'); setMenu(null); openList(open.id); loadLists(); }}><Icon n="trash" size={18} />Remove from this playlist</button>
            )}
          </div>
        </CtxMenu>
      )}
      {lmenu && (
        <CtxMenu x={lmenu.x} y={lmenu.y} onClose={() => setLmenu(null)}>
          {(() => {
            const p = lmenu.p, liked = p === 'liked', close = () => setLmenu(null);
            const play = async (shuffleOn = false) => {
              close();
              const tracks: T[] = liked ? likes : ((await api('/api/playlists/' + p.id)).tracks || []);
              if (!tracks.length) return say(liked ? 'No liked songs yet' : 'This playlist is empty');
              if (shuffleOn) setShuffle(true);
              playNow(tracks, shuffleOn ? Math.floor(Math.random() * tracks.length) : 0, liked ? 'Liked Songs' : p.name, true);
            };
            return (
              <>
                <div className="dlg-song ctx-song"><span className={'cv' + (liked ? ' liked' : !coverUrl(p) ? ' gen' : '')} style={liked ? undefined : coverStyle(p)}>{liked ? <Icon n="heart" solid size={18} /> : !coverUrl(p) && <i className="ini">{coverInitial(p)}</i>}</span><div><b>{liked ? 'Liked Songs' : p.name}</b><span>{liked ? 'Playlist' : p.role === 'collab' ? 'Collaborative playlist' : p.role === 'saved' ? 'Saved playlist' : 'Your playlist'}</span></div></div>
                <div className="dlg-list" role="menu">
                  <button role="menuitem" onClick={() => { close(); router.push(liked ? '/liked' : '/playlist/' + p.id); }}><Icon n="library" size={18} />Open</button>
                  <button role="menuitem" onClick={() => play()}><Icon n="play" solid size={18} />Play</button>
                  <button role="menuitem" onClick={() => play(true)}><Icon n="shuffle" size={18} />Shuffle play</button>
                  <button role="menuitem" onClick={async () => { close(); const tracks: T[] = liked ? likes : ((await api('/api/playlists/' + p.id)).tracks || []); openPlaylistDownload(liked ? 'Liked Songs' : p.name, tracks); }}><Icon n="zip" size={18} />Download playlist (MP3)</button>
                  {!liked && p.role === 'owner' && <button role="menuitem" onClick={() => { close(); A.editList(p); }}><Icon n="edit" size={18} />Name &amp; details</button>}
                  {!liked && p.role === 'owner' && <button role="menuitem" className="danger" onClick={() => { close(); setDel(p); }}><Icon n="trash" size={18} />Delete playlist</button>}
                  {!liked && p.role === 'saved' && <button role="menuitem" className="danger" onClick={async () => { close(); const d = await api(`/api/playlists/${p.id}/save`, 'DELETE'); if (d.error) return say(d.error); say('Removed from your library'); loadLists(); }}><Icon n="trash" size={18} />Remove from library</button>}
                </div>
              </>
            );
          })()}
        </CtxMenu>
      )}
      {pick && (
        <Dialog onClose={() => setPick(null)} title="Add to playlist">
          <h3 className="dlg-title">Add to playlist</h3>
          <div className="dlg-list">
            {lists.filter((p: any) => p.role !== 'saved').map((p: any) => <button key={p.id} disabled={p.count >= MAX_LIST} onClick={() => addToList(p.id)}><span className={'cv' + (coverUrl(p) ? '' : ' gen')} style={coverStyle(p)}>{!coverUrl(p) && <i className="ini">{coverInitial(p)}</i>}</span>{p.name}<small>{p.count >= MAX_LIST ? 'Full' : `${p.count}/${MAX_LIST}`}</small></button>)}
          </div>
          {!lists.length && <p className="mute">You have no playlists yet.</p>}
          <div className="dlg-actions">
            <button className="btn" onClick={() => setPick(null)}>Cancel</button>
            <button className="btn solid" onClick={() => { setPick(null); newList(); }}>New playlist</button>
          </div>
        </Dialog>
      )}
      {lm && open && (
        <Dialog onClose={() => setLm(false)} title="Playlist options" small>
          <div className="dlg-list">
            <button onClick={() => { setLm(false); editList(open); }}><Icon n="edit" size={18} />Edit details</button>
            <button className="danger" onClick={() => { setLm(false); setDel(open); }}><Icon n="trash" size={18} />Delete playlist</button>
          </div>
        </Dialog>
      )}
      {del && (
        <Dialog onClose={() => setDel(null)} title="Delete playlist" small>
          <h3 className="dlg-title">Delete {del.name}?</h3>
          <p className="mute">The playlist and its cover are removed. Your liked songs stay as they are.</p>
          <div className="dlg-actions">
            <button className="btn" autoFocus onClick={() => setDel(null)}>Cancel</button>
            <button className="btn solid danger" onClick={async () => { await api('/api/playlists/' + del.id, 'DELETE'); setDel(null); loadLists(); say('Playlist deleted'); if (pathname === '/playlist/' + del.id) { setOpen(null); router.replace('/library'); } }}>Delete playlist</button>
          </div>
        </Dialog>
      )}
      {more && !mob && (
        <Dialog onClose={() => setMore(false)} title="More">
          <div className="dlg-user"><span className={'av' + avCls} style={avImg}>{!user.avatar && initial}</span><div><b>{shown}</b><span className="mute small">{user.email}</span></div></div>
          <div className="dlg-list">
            <button onClick={() => { setMore(false); router.push('/u/' + user.username); }}><Icon n="user" size={18} />My profile</button>
            {NAV.filter((n) => !TABBAR.includes(n.k) && n.k !== 'Lyrics').map((n) => <button key={n.k} onClick={() => go_tab(n.k)}><Icon n={n.icon} size={18} />{n.label}</button>)}
            <button onClick={() => { setMore(false); router.push('/shortcuts'); }}><Icon n="keys" size={18} />Keyboard shortcuts</button>
            <button onClick={() => { setMore(false); router.push('/help'); }}><Icon n="help" size={18} />Help &amp; Contact</button>
            <button onClick={() => { setMore(false); router.push('/download'); }}><Icon n="download" size={18} />Get the app</button>
            <button className="danger" onClick={logout}><Icon n="logout" size={18} />Log out</button>
          </div>
        </Dialog>
      )}
      {abOpen && track && (
        <AbLoopDialog
          ab={ab}
          cur={cur}
          dur={dur}
          title={track.title}
          onSetAb={setAb}
          onClearAb={clearAb}
          onToggleAb={toggleAb}
          onSeekTo={seekTo}
          onClose={() => setAbOpen(false)}
        />
      )}
      {edit && <Editor init={edit} close={() => setEdit(null)} saved={() => { setEdit(null); loadLists(); if (open) openList(open.id); }} />}
      {toast && <div className="toast" role="status" key={toast}>{toast}{A.toastAct && <button type="button" className="toast-act" onClick={A.toastAct.fn}>{A.toastAct.label}</button>}</div>}
      <DownloadOverlays mgr={dlMgr} />
      <NavBar pathname={pathname} />
    </div>
  );
}