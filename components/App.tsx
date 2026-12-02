'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import Icon from './Icon';
import Logo from './Logo';
import Player, { NowPanel } from './Player';
import { Dialog, Lyrics, Editor, Import, Stats } from './Views';
import { T, api, fmt } from '@/lib/types';

const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'];
const NAV = [
  { k: 'Home', label: 'Home', icon: 'home' },
  { k: 'Queue', label: 'Queue', icon: 'queue' },
  { k: 'Liked', label: 'Liked', icon: 'heart' },
  { k: 'Lists', label: 'Library', icon: 'library' },
  { k: 'Lyrics', label: 'Lyrics', icon: 'lyrics' },
  { k: 'Stats', label: 'Wrapped', icon: 'stats' },
  { k: 'Import', label: 'Import', icon: 'import' },
];
const TABBAR = ['Home', 'Liked', 'Lists', 'Queue'];
const RAIL = ['Home', 'Queue', 'Lyrics', 'Stats', 'Import'];

type Ctx = 'home' | 'queue' | 'liked' | 'list';

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <Logo kind="mark" />
      <div><h3>{title}</h3><p>{body}</p></div>
    </div>
  );
}

export default function App({ user, onLogout }: { user: any; onLogout: () => void }) {
  const [tab, setTab] = useState('Home');
  const [q, setQ] = useState(''); const [results, setResults] = useState<T[]>([]); const [busy, setBusy] = useState(false); const [searched, setSearched] = useState(false);
  const [queue, setQueue] = useState<T[]>([]); const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false); const [cur, setCur] = useState(0); const [dur, setDur] = useState(0);
  const [shuffle, setShuffle] = useState(false); const [repeat, setRepeat] = useState(false);
  const [likes, setLikes] = useState<T[]>([]); const [lists, setLists] = useState<any[]>([]); const [open, setOpen] = useState<any>(null);
  const [pick, setPick] = useState<T | null>(null); const [edit, setEdit] = useState<any>(null); const [del, setDel] = useState<any>(null);
  const [menu, setMenu] = useState<{ t: T; i: number; ctx: Ctx } | null>(null); const [more, setMore] = useState(false);
  const [lyrics, setLyrics] = useState<any>(null); const [stats, setStats] = useState<any>(null); const [range, setRange] = useState('all');
  const [toast, setToast] = useState(''); const [ready, setReady] = useState(false); const [bump, setBump] = useState(0);
  const [sheet, setSheet] = useState(false); const [over, setOver] = useState<number | null>(null);
  const [vol, setVol] = useState(80); const lastVol = useRef(80); const searchEl = useRef<HTMLInputElement>(null);
  const yt = useRef<any>(null), started = useRef(false), loaded = useRef(false), logged = useRef(''), nextRef = useRef<any>(null);
  const dragFrom = useRef<number | null>(null), toastT = useRef<any>(null), act = useRef<any>({}), stage = useRef<HTMLDivElement>(null);
  const track = queue[idx];

  const say = (m: string) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(''), 2200); };
  const liked = (id: string) => likes.some((l) => l.id === id);
  const go_tab = (k: string) => { setTab(k); setOpen(null); setMore(false); stage.current?.scrollTo({ top: 0 }); };

  const loadLists = useCallback(async () => setLists((await api('/api/playlists')).playlists || []), []);
  useEffect(() => {
    api('/api/likes').then((d) => setLikes(d.tracks || []));
    loadLists();
    api('/api/queue').then((d) => { setQueue(d.items || []); setIdx(d.idx || 0); loaded.current = true; });
  }, [loadLists]);

  // YouTube player
  useEffect(() => {
    const w: any = window;
    const init = () => {
      yt.current = new w.YT.Player('yt', {
        height: '90', width: '160', playerVars: { playsinline: 1, controls: 0, rel: 0 },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e: any) => { if (e.data === 1) setPlaying(true); if (e.data === 2) setPlaying(false); if (e.data === 0) nextRef.current?.(true); },
        },
      });
    };
    if (w.YT?.Player) init();
    else { w.onYouTubeIframeAPIReady = init; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }
  }, []);
  useEffect(() => {
    if (!ready || !track) return;
    logged.current = ''; setCur(0);
    started.current ? yt.current.loadVideoById(track.id) : yt.current.cueVideoById(track.id);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, artwork: [{ src: track.thumb }] });
      navigator.mediaSession.setActionHandler('play', () => yt.current.playVideo());
      navigator.mediaSession.setActionHandler('pause', () => yt.current.pauseVideo());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextRef.current?.());
      navigator.mediaSession.setActionHandler('previoustrack', () => act.current.prev?.());
    }
  }, [track?.id, ready, bump]); // eslint-disable-line
  useEffect(() => {
    const t = setInterval(() => {
      if (!yt.current?.getCurrentTime || !track) return;
      const c = yt.current.getCurrentTime() || 0; setCur(c); setDur(yt.current.getDuration() || track.duration);
      if (c >= 30 && logged.current !== track.id + bump) {
        logged.current = track.id + bump;
        api('/api/history', 'POST', { id: track.id, title: track.title, artist: track.artist, seconds: Math.round(yt.current.getDuration() || 180) });
      }
    }, 500);
    return () => clearInterval(t);
  }, [track?.id, bump]); // eslint-disable-line
  useEffect(() => { // save queue (debounced)
    if (!loaded.current) return;
    const t = setTimeout(() => api('/api/queue', 'PUT', { items: queue, idx }), 800);
    return () => clearTimeout(t);
  }, [queue, idx]);
  useEffect(() => { // lyrics
    setLyrics(null); if (!track || tab !== 'Lyrics') return;
    api(`/api/lyrics?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`).then(setLyrics);
  }, [track?.id, tab]); // eslint-disable-line
  useEffect(() => { if (tab === 'Stats') { setStats(null); api('/api/stats?range=' + range).then(setStats); } }, [tab, range]);

  useEffect(() => { try { const v = localStorage.getItem('vh_vol'); if (v !== null) setVol(+v); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem('vh_vol', String(vol)); } catch {} }, [vol]);
  useEffect(() => { if (ready) yt.current?.setVolume?.(vol); }, [vol, ready, track?.id, bump]);

  // actions
  const playNow = (list: T[], i = 0) => { started.current = true; setQueue(list); setIdx(i); setBump((b) => b + 1); };
  const go = (i: number) => { started.current = true; setIdx(i); setBump((b) => b + 1); };
  const addQ = (t: T) => { if (!queue.length) return playNow([t]); setQueue([...queue, t]); say('Added to queue'); };
  const addNext = (t: T) => { if (!queue.length) return playNow([t]); const n = [...queue]; n.splice(idx + 1, 0, t); setQueue(n); say('Plays next'); };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= queue.length || from === to) return;
    const n = [...queue]; const [it] = n.splice(from, 1); n.splice(to, 0, it); setQueue(n);
    setIdx(from === idx ? to : from < idx && to >= idx ? idx - 1 : from > idx && to <= idx ? idx + 1 : idx);
  };
  const removeQ = (i: number) => { const n = queue.filter((_, k) => k !== i); setQueue(n); setIdx(Math.max(0, Math.min(i < idx ? idx - 1 : idx, n.length - 1))); };
  const next = async (auto = false) => {
    if (auto && repeat && queue.length === 1) { yt.current.seekTo(0); yt.current.playVideo(); return; }
    if (shuffle && queue.length > 1) return go(Math.floor(Math.random() * queue.length));
    if (idx + 1 < queue.length) return go(idx + 1);
    if (repeat) return go(0);
    if (track) { // autoplay: more from the same artist
      const d = await api('/api/search?q=' + encodeURIComponent(track.artist));
      const n = (d.tracks || []).find((x: T) => !queue.some((y) => y.id === x.id));
      if (n) { setQueue((qq) => [...qq, n]); go(queue.length); }
    }
  };
  nextRef.current = next;
  const prev = () => (cur > 5 || idx === 0 ? yt.current?.seekTo(0) : go(idx - 1));
  const toggle = () => { if (!track) return; started.current = true; if (playing) yt.current.pauseVideo(); else yt.current.playVideo(); };
  const like = async (t: T) => {
    if (liked(t.id)) { setLikes(likes.filter((l) => l.id !== t.id)); await api('/api/likes?id=' + t.id, 'DELETE'); }
    else { setLikes([t, ...likes]); await api('/api/likes', 'POST', t); say('Added to Liked'); }
  };
  const search = async (text = q) => {
    if (!text.trim()) return; go_tab('Home'); setBusy(true); setSearched(true);
    const d = await api('/api/search?q=' + encodeURIComponent(text)); setBusy(false);
    d.error ? say(d.error) : setResults(d.tracks);
  };
  const addToList = async (id: number) => { await api(`/api/playlists/${id}/tracks`, 'POST', pick); setPick(null); say('Added to playlist'); loadLists(); if (open?.id === id) openList(id); };
  const openList = async (id: number) => setOpen(await api('/api/playlists/' + id));
  const logout = async () => { await api('/api/auth/logout', 'POST'); onLogout(); };
  const mute = () => { if (vol > 0) { lastVol.current = vol; setVol(0); } else setVol(lastVol.current || 80); };
  const focusSearch = () => { go_tab('Home'); setTimeout(() => searchEl.current?.focus(), 30); };
  const openFromLib = (id: number) => { setTab('Lists'); setMore(false); stage.current?.scrollTo({ top: 0 }); openList(id); };
  const seekTo = (s: number) => { if (track) { yt.current?.seekTo(s, true); setCur(s); } };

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
  const renderRow = (t: T, i: number, ctx: Ctx, key: any) => {
    const isCur = ctx === 'queue' ? i === idx && !!track : track?.id === t.id;
    const play = () => (ctx === 'queue' ? go(i) : ctx === 'home' ? playNow(results, i) : ctx === 'liked' ? playNow(likes, i) : playNow(open.tracks, i));
    return (
      <div
        key={key}
        className={'row' + (ctx === 'queue' ? ' q' : '') + (isCur ? ' cur' : '') + (over === i && ctx === 'queue' ? ' over' : '')}
        style={{ ['--i' as any]: Math.min(i, 14) }}
        draggable={ctx === 'queue'}
        onDragStart={() => { dragFrom.current = i; }}
        onDragOver={(e) => { if (ctx === 'queue') { e.preventDefault(); setOver(i); } }}
        onDragLeave={() => setOver(null)}
        onDrop={() => { if (ctx === 'queue' && dragFrom.current !== null) move(dragFrom.current, i); dragFrom.current = null; setOver(null); }}
        onDragEnd={() => { dragFrom.current = null; setOver(null); }}
      >
        {ctx === 'queue' && <span className="grip" aria-hidden="true"><Icon n="grip" size={16} /></span>}
        <button className="num" onClick={play} aria-label={`Play ${t.title}`}>
          {isCur && playing ? <span className="eq"><i /><i /><i /></span> : <><span className="n">{i + 1}</span><span className="hov"><Icon n="play" solid size={16} /></span></>}
        </button>
        <div className="tt" onClick={play}>
          <img src={t.thumb} alt="" loading="lazy" />
          <div className="info">
            <b>{t.title}</b>
            <span>{t.artist}</span>
          </div>
        </div>
        <button className={'ib lk' + (liked(t.id) ? ' on' : '')} onClick={() => like(t)} aria-label={liked(t.id) ? 'Remove from Liked' : 'Add to Liked'} aria-pressed={liked(t.id)}><Icon n="heart" solid={liked(t.id)} size={18} /></button>
        <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
        <button className="ib mo" onClick={() => setMenu({ t, i, ctx })} aria-label="More options"><Icon n="more" size={18} /></button>
      </div>
    );
  };

  const head = (isQueue = false) => (
    <div className={'thead' + (isQueue ? ' q' : '')}>{isQueue && <span />}<span>#</span><span>Title</span><span /><span className="dcol">Time</span><span /></div>
  );

  const moreActive = !TABBAR.includes(tab);
  const initial = (user.username || '?')[0].toUpperCase();
  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

  return (
    <div className="app">
      <div className="backdrop" aria-hidden="true">
        {track && <i key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} />}
      </div>

      {/* desktop sidebar */}
      <aside className="rail">
        <div className="panel navcard">
          <Logo kind="word" reveal />
          <nav className="nav" aria-label="Main">
            <button className={tab === 'Home' ? 'on' : ''} onClick={() => go_tab('Home')} aria-current={tab === 'Home' ? 'page' : undefined}><Icon n="home" size={24} solid={tab === 'Home'} />Home</button>
            <button onClick={focusSearch}><Icon n="search" size={24} />Search</button>
            {RAIL.filter((k) => k !== 'Home').map((k) => { const n = NAV.find((x) => x.k === k)!; return (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => go_tab(k)} aria-current={tab === k ? 'page' : undefined}>
                <Icon n={n.icon} size={24} />{n.label}
                {k === 'Queue' && queue.length > 0 && <span className="count">{queue.length}</span>}
              </button>
            ); })}
          </nav>
        </div>

        <div className="panel lib">
          <div className="lib-h">
            <button className={'lib-t' + (tab === 'Lists' && !open ? ' on' : '')} onClick={() => go_tab('Lists')}><Icon n="library" size={24} />Your Library</button>
            <button className="ib" onClick={() => setEdit({ name: '', cover: null })} aria-label="New playlist"><Icon n="plus" size={20} /></button>
          </div>
          <div className="lib-l">
            <button className={'lib-i' + (tab === 'Liked' ? ' on' : '')} onClick={() => go_tab('Liked')}>
              <span className="cv liked"><Icon n="heart" solid size={20} /></span>
              <div><b>Liked Songs</b><span>Playlist &middot; {countOf(likes.length)}</span></div>
            </button>
            {lists.map((p) => (
              <button key={p.id} className={'lib-i' + (tab === 'Lists' && open?.id === p.id ? ' on' : '')} onClick={() => openFromLib(p.id)}>
                <span className="cv" style={p.cover ? { backgroundImage: `url("${p.cover}")` } : undefined}>{!p.cover && <Icon n="list" size={20} />}</span>
                <div><b>{p.name}</b><span>Playlist &middot; {countOf(p.count)}</span></div>
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* phone header */}
      <header className="mhead">
        <Logo kind="mark" />
        <button className="av" onClick={() => setMore(true)} aria-label="Account and more">{initial}</button>
      </header>

      <main className="stage panel" ref={stage}>
        {track && <div className="hero-bg" key={track.id} style={{ backgroundImage: `url("${track.thumb}")` }} aria-hidden="true" />}
        <div className="topbar">
          <form className="sbox" onSubmit={(e) => { e.preventDefault(); search(); }} role="search">
            <Icon n="search" size={22} />
            <input ref={searchEl} placeholder="What do you want to play?" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" enterKeyHint="search" />
            {q && <button type="button" className="ib bare" onClick={() => setQ('')} aria-label="Clear search"><Icon n="x" size={18} /></button>}
          </form>
          <button className="av" onClick={() => setMore(true)} aria-label="Account and more">{initial}</button>
        </div>

        <div className="view" key={tab + (open ? open.id : '')}>
          {tab === 'Home' && <>
            <h1 className="title">{hello}</h1>
            <div className="chips">{CATS.map((c) => <button key={c} className="chip" onClick={() => { setQ(c + ' songs'); search(c + ' songs'); }}>{c}</button>)}</div>
            {busy && <p className="mute pad">Searching...</p>}

            {!searched && (<>
              <div className="quick">
                <button onClick={() => go_tab('Liked')}><span className="cv liked"><Icon n="heart" solid size={22} /></span><b>Liked Songs</b></button>
                {lists.slice(0, 7).map((p) => (
                  <button key={p.id} onClick={() => openFromLib(p.id)}>
                    <span className="cv" style={p.cover ? { backgroundImage: `url("${p.cover}")` } : undefined}>{!p.cover && <Icon n="list" size={22} />}</span><b>{p.name}</b>
                  </button>
                ))}
              </div>
              {queue.length > 0 ? (
                <section>
                  <h2 className="sec">Jump back in</h2>
                  <div className="cards">
                    {queue.slice(0, 10).map((t, i) => (
                      <button key={t.id + i} className="card" style={{ ['--i' as any]: i }} onClick={() => go(i)}>
                        <div className="art"><img src={t.thumb} alt="" loading="lazy" /><span className="pb"><Icon n="play" solid size={20} /></span></div>
                        <b>{t.title}</b><span>{t.artist}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                <Empty title="Start with a song" body="Search above or pick a category. Everything you play lands in your queue." />
              )}
            </>)}

            {searched && !busy && !results.length && <Empty title="Nothing found" body="Try the song name with the artist, like the way you would say it out loud." />}
            {searched && results.length > 0 && <>{head()}{results.map((t, i) => renderRow(t, i, 'home', t.id))}</>}
          </>}

          {tab === 'Queue' && <>
            <h1 className="title">Queue</h1>
            <div className="bar-actions">
              <span className="mute">{countOf(queue.length)}. Drag to reorder.</span>
              {queue.length > 1 && <button className="btn sm" onClick={() => { setQueue(track ? [track] : []); setIdx(0); }}>Clear the rest</button>}
            </div>
            {!queue.length && <Empty title="The queue is empty" body="Add songs from search with the menu on any row, or play a playlist." />}
            {queue.length > 0 && head(true)}
            {queue.map((t, i) => renderRow(t, i, 'queue', t.id + '-' + i))}
          </>}

          {tab === 'Liked' && <>
            <div className="hero liked-hero">
              <span className="cv liked big"><Icon n="heart" solid size={72} /></span>
              <div className="hero-t"><span className="kicker">Playlist</span><h1 className="title">Liked Songs</h1><p className="mute"><b>{user.username}</b> &middot; {countOf(likes.length)}</p></div>
            </div>
            <div className="action-row">
              <button className="playbig" disabled={!likes.length} onClick={() => playNow(likes)} aria-label="Play all"><Icon n="play" solid size={26} /></button>
            </div>
            {!likes.length && <Empty title="No likes yet" body="Tap the heart on any song and it will wait for you here." />}
            {likes.length > 0 && head()}
            {likes.map((t, i) => renderRow(t, i, 'liked', t.id))}
          </>}

          {tab === 'Lists' && !open && <>
            <h1 className="title">Your Library</h1>
            <div className="bar-actions">
              <span className="mute">{lists.length} {lists.length === 1 ? 'playlist' : 'playlists'}</span>
              <button className="btn solid sm" onClick={() => setEdit({ name: '', cover: null })}><Icon n="plus" size={16} />New playlist</button>
            </div>
            {!lists.length && <Empty title="Make your first playlist" body="Give it a name and a cover. Drop an image or paste one with Ctrl+V." />}
            <div className="cards">
              <button className="card" onClick={() => go_tab('Liked')}>
                <div className="art"><span className="cv liked big"><Icon n="heart" solid size={56} /></span><span className="pb"><Icon n="play" solid size={20} /></span></div>
                <b>Liked Songs</b><span>{countOf(likes.length)}</span>
              </button>
              {lists.map((p, i) => (
                <button key={p.id} className="card" style={{ ['--i' as any]: Math.min(i, 14) }} onClick={() => openList(p.id)}>
                  <div className="art"><div className="cv big" style={p.cover ? { backgroundImage: `url("${p.cover}")` } : undefined}>{!p.cover && p.name[0]?.toUpperCase()}</div><span className="pb"><Icon n="play" solid size={20} /></span></div>
                  <b>{p.name}</b><span>{countOf(p.count)}</span>
                </button>
              ))}
            </div>
          </>}

          {tab === 'Lists' && open && !open.error && <>
            <button className="back" onClick={() => setOpen(null)}><Icon n="up" size={16} />Your Library</button>
            <div className="hero" style={open.cover ? { ['--hero' as any]: `url("${open.cover}")` } : undefined}>
              <div className="cv big" style={open.cover ? { backgroundImage: `url("${open.cover}")` } : undefined}>{!open.cover && open.name[0]?.toUpperCase()}</div>
              <div className="hero-t"><span className="kicker">Playlist</span><h1 className="title">{open.name}</h1><p className="mute"><b>{user.username}</b> &middot; {countOf(open.tracks.length)}</p></div>
            </div>
            <div className="action-row">
              <button className="playbig" disabled={!open.tracks.length} onClick={() => playNow(open.tracks)} aria-label="Play all"><Icon n="play" solid size={26} /></button>
              <button className="ib lg" onClick={() => setEdit({ id: open.id, name: open.name, cover: open.cover })} aria-label="Edit playlist"><Icon n="edit" size={22} /></button>
              <button className="ib lg" onClick={() => setDel(open)} aria-label="Delete playlist"><Icon n="trash" size={22} /></button>
            </div>
            {!open.tracks.length && <Empty title="This playlist is empty" body="Open the menu on any song and choose Add to playlist." />}
            {open.tracks.length > 0 && head()}
            {open.tracks.map((t: T, i: number) => renderRow(t, i, 'list', t.row))}
          </>}

          {tab === 'Lyrics' && <>
            <h1 className="title">Lyrics</h1>
            {track && <p className="mute pad">{track.title} &middot; {track.artist}</p>}
            {!track && <Empty title="Nothing playing" body="Play a song and its lyrics follow along here. Tap a line to jump to it." />}
            {track && !lyrics && <p className="mute pad">Finding lyrics...</p>}
            {track && lyrics && <Lyrics data={lyrics} cur={cur} onSeek={seekTo} />}
          </>}

          {tab === 'Stats' && <>
            <h1 className="title">Your Wrapped</h1>
            <div className="chips">{['month', 'year', 'all'].map((r) => <button key={r} className={'chip' + (range === r ? ' on' : '')} onClick={() => setRange(r)}>{r === 'all' ? 'All time' : 'Last ' + r}</button>)}</div>
            {!stats && <p className="mute pad">Counting...</p>}
            {stats && (stats.plays
              ? <Stats stats={stats} />
              : <Empty title="No plays yet" body="A song counts after 30 seconds of listening. Play a few and come back." />)}
          </>}

          {tab === 'Import' && <>
            <h1 className="title">Import from Spotify</h1>
            <Import lists={lists} say={say} reload={loadLists} />
          </>}
        </div>
      </main>

      <NowPanel track={track} liked={track ? liked(track.id) : false} queue={queue} idx={idx} onLike={() => track && like(track)} onGo={go} onMore={() => track && setMenu({ t: track, i: idx, ctx: 'home' })} />

      <Player
        track={track} playing={playing} cur={cur} dur={dur} shuffle={shuffle} repeat={repeat} liked={track ? liked(track.id) : false} vol={vol} tab={tab}
        open={sheet} onClose={() => setSheet(false)} onToggle={toggle} onPrev={prev} onNext={() => next()}
        onShuffle={() => setShuffle(!shuffle)} onRepeat={() => setRepeat(!repeat)} onLike={() => track && like(track)}
        onSeek={(f: number) => dur && seekTo(f * dur)} onSeekBy={(s: number) => seekTo(Math.max(0, Math.min(dur, cur + s)))}
        onVol={setVol} onMute={mute}
        onLyrics={() => { go_tab('Lyrics'); setSheet(false); }} onQueue={() => { go_tab('Queue'); setSheet(false); }}
        onMore={() => track && setMenu({ t: track, i: idx, ctx: 'home' })}
      />

      {/* phone mini player + tab bar */}
      {track && !sheet && (
        <div className="mini" onClick={() => setSheet(true)} role="button" tabIndex={0} aria-label="Open player" onKeyDown={(e) => { if (e.key === 'Enter') setSheet(true); }}>
          <span className="mini-bg" style={{ backgroundImage: `url("${track.thumb}")` }} />
          <i className="mini-p" style={{ width: (dur ? (cur / dur) * 100 : 0) + '%' }} />
          <img src={track.thumb} alt="" />
          <div className="info"><b>{track.title}</b><span>{track.artist}</span></div>
          <button className={'mini-btn mini-like' + (liked(track.id) ? ' on' : '')} onClick={(e) => { e.stopPropagation(); like(track); }} aria-label={liked(track.id) ? 'Remove from Liked' : 'Add to Liked'}><Icon n="heart" solid={liked(track.id)} size={22} /></button>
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
            <button onClick={() => { like(menu.t); setMenu(null); }}><Icon n="heart" solid={liked(menu.t.id)} size={18} />{liked(menu.t.id) ? 'Remove from Liked' : 'Add to Liked'}</button>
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
            {lists.map((p) => <button key={p.id} onClick={() => addToList(p.id)}><Icon n="list" size={18} />{p.name}<small>{p.count}</small></button>)}
          </div>
          {!lists.length && <p className="mute">You have no playlists yet.</p>}
          <div className="dlg-actions">
            <button className="btn" onClick={() => setPick(null)}>Cancel</button>
            <button className="btn solid" onClick={() => { setPick(null); setTab('Lists'); setOpen(null); setEdit({ name: '', cover: null }); }}>New playlist</button>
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
          <div className="dlg-user"><span className="av">{initial}</span><b>{user.username}</b></div>
          <div className="dlg-list">
            {NAV.filter((n) => !TABBAR.includes(n.k)).map((n) => <button key={n.k} className="m-only" onClick={() => go_tab(n.k)}><Icon n={n.icon} size={18} />{n.label}</button>)}
            <button onClick={logout}><Icon n="logout" size={18} />Log out</button>
          </div>
        </Dialog>
      )}
      {edit && <Editor init={edit} close={() => setEdit(null)} saved={() => { setEdit(null); loadLists(); if (open) openList(open.id); }} />}
      {toast && <div className="toast" role="status" key={toast}>{toast}</div>}
    </div>
  );
}
