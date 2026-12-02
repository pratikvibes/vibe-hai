'use client';
import { useEffect, useRef, useState, useCallback } from 'react';

type T = { id: string; title: string; artist: string; thumb: string; duration: number; row?: number };
const api = async (url: string, method = 'GET', body?: any) => {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
};
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood'];
const TABS = ['Home', 'Queue', 'Liked', 'Lists', 'Lyrics', 'Stats', 'Import'];
const BARS = Array.from({ length: 56 }, (_, i) => 18 + 82 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.55)));

async function toCover(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = c.height = 300;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 300, 300);
  return c.toDataURL('image/jpeg', 0.8);
}

export default function App({ user, onLogout }: { user: any; onLogout: () => void }) {
  const [tab, setTab] = useState('Home');
  const [q, setQ] = useState(''); const [results, setResults] = useState<T[]>([]); const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<T[]>([]); const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false); const [cur, setCur] = useState(0); const [dur, setDur] = useState(0);
  const [shuffle, setShuffle] = useState(false); const [repeat, setRepeat] = useState(false);
  const [likes, setLikes] = useState<T[]>([]); const [lists, setLists] = useState<any[]>([]); const [open, setOpen] = useState<any>(null);
  const [pick, setPick] = useState<T | null>(null); const [edit, setEdit] = useState<any>(null);
  const [lyrics, setLyrics] = useState<any>(null); const [stats, setStats] = useState<any>(null); const [range, setRange] = useState('all');
  const [toast, setToast] = useState(''); const [ready, setReady] = useState(false); const [bump, setBump] = useState(0);
  const yt = useRef<any>(null), started = useRef(false), loaded = useRef(false), logged = useRef(''), nextRef = useRef<any>(null);
  const track = queue[idx];
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2200); };
  const liked = (id: string) => likes.some((l) => l.id === id);

  const loadLists = useCallback(async () => setLists((await api('/api/playlists')).playlists || []), []);
  useEffect(() => {
    api('/api/likes').then((d) => setLikes(d.tracks || []));
    loadLists();
    api('/api/queue').then((d) => { setQueue(d.items || []); setIdx(d.idx || 0); loaded.current = true; });
  }, [loadLists]);

  // YouTube player
  useEffect(() => {
    const w: any = window;
    const init = () => { yt.current = new w.YT.Player('yt', { height: '90', width: '160', playerVars: { playsinline: 1, controls: 0, rel: 0 },
      events: { onReady: () => setReady(true), onStateChange: (e: any) => { if (e.data === 1) setPlaying(true); if (e.data === 2) setPlaying(false); if (e.data === 0) nextRef.current?.(true); } } }); };
    if (w.YT?.Player) init(); else { w.onYouTubeIframeAPIReady = init; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }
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
      navigator.mediaSession.setActionHandler('previoustrack', () => prev());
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
  useEffect(() => { if (tab === 'Stats') api('/api/stats?range=' + range).then(setStats); }, [tab, range]);

  // actions
  const playNow = (list: T[], i = 0) => { started.current = true; setQueue(list); setIdx(i); setBump((b) => b + 1); };
  const go = (i: number) => { started.current = true; setIdx(i); setBump((b) => b + 1); };
  const addQ = (t: T) => { if (!queue.length) return playNow([t]); setQueue([...queue, t]); say('Added to queue'); };
  const addNext = (t: T) => { if (!queue.length) return playNow([t]); const n = [...queue]; n.splice(idx + 1, 0, t); setQueue(n); say('Plays next'); };
  const next = async (auto = false) => {
    if (auto && repeat && queue.length === 1) { yt.current.seekTo(0); yt.current.playVideo(); return; }
    if (shuffle && queue.length > 1) return go(Math.floor(Math.random() * queue.length));
    if (idx + 1 < queue.length) return go(idx + 1);
    if (repeat) return go(0);
    if (track) { // autoplay: related by artist
      const d = await api('/api/search?q=' + encodeURIComponent(track.artist));
      const n = (d.tracks || []).find((x: T) => !queue.some((y) => y.id === x.id));
      if (n) { setQueue((qq) => [...qq, n]); go(queue.length); }
    }
  };
  nextRef.current = next;
  const prev = () => (cur > 5 || idx === 0 ? yt.current?.seekTo(0) : go(idx - 1));
  const toggle = () => { if (!track) return; started.current = true; if (playing) yt.current.pauseVideo(); else if (cur === 0 && !started.current) setBump((b) => b + 1); else yt.current.playVideo(); };
  const like = async (t: T) => {
    if (liked(t.id)) { setLikes(likes.filter((l) => l.id !== t.id)); await api('/api/likes?id=' + t.id, 'DELETE'); }
    else { setLikes([t, ...likes]); await api('/api/likes', 'POST', t); say('Added to Liked'); }
  };
  const search = async (text = q) => {
    if (!text.trim()) return; setTab('Home'); setBusy(true);
    const d = await api('/api/search?q=' + encodeURIComponent(text)); setBusy(false);
    d.error ? say(d.error) : setResults(d.tracks);
  };
  const addToList = async (id: number) => { await api(`/api/playlists/${id}/tracks`, 'POST', pick); setPick(null); say('Added to playlist'); loadLists(); if (open?.id === id) openList(id); };
  const openList = async (id: number) => setOpen(await api('/api/playlists/' + id));
  const logout = async () => { await api('/api/auth/logout', 'POST'); onLogout(); };

  const Row = ({ t, i, extra }: { t: T; i?: number; extra?: any }) => (
    <div className={'row' + (track?.id === t.id && i === idx ? ' cur' : '')}>
      <img src={t.thumb} alt="" loading="lazy" />
      <div style={{ minWidth: 0 }}><b>{t.title}</b><span>{t.artist} {t.duration ? '· ' + fmt(t.duration) : ''}</span></div>
      <div className="acts">
        {extra}
        <button className="btn sm" onClick={() => like(t)}>{liked(t.id) ? 'Unlike' : 'Like'}</button>
        <button className="btn sm" onClick={() => addNext(t)}>Next</button>
        <button className="btn sm" onClick={() => addQ(t)}>Queue</button>
        <button className="btn sm" onClick={() => setPick(t)}>List</button>
      </div>
    </div>
  );

  return (
    <div className="shell">
      <header className="top">
        <div className="brand"><img src="/logo-wordmark.png" alt="Vibe Hai" /></div>
        <form className="search" onSubmit={(e) => { e.preventDefault(); search(); }}>
          <input placeholder="Search for songs, artists" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        </form>
        <div className="who"><span>{user.username}</span><button className="btn sm" onClick={logout}>Log out</button></div>
      </header>
      <nav className="side">{TABS.map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setOpen(null); }}>{t}</button>)}</nav>

      <div className="main">
        <section>
          <div className={'deck' + (playing ? ' play' : '')}>
            <div className="platter"><div className="label">33⅓ RPM</div></div><div className="pivot" /><div className="arm" />
          </div>
          <div className="np">
            <div><h2>{track?.title || 'Nothing playing'}</h2><small>{track?.artist || 'Search a song to start'}</small></div>
            {track && <button className="btn sm" onClick={() => like(track)}>{liked(track.id) ? 'Liked' : 'Like'}</button>}
          </div>
          <div className="wave" role="slider" aria-label="Seek" aria-valuenow={Math.round(cur)} onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect(); if (dur) yt.current.seekTo(((e.clientX - r.left) / r.width) * dur, true);
          }}>{BARS.map((h, i) => <i key={i} className={i / BARS.length < (dur ? cur / dur : 0) ? 'd' : ''} style={{ height: h + '%' }} />)}</div>
          <div className="time"><span>{fmt(cur)}</span><span>{fmt(dur)}</span></div>
          <div className="ctl">
            <button className={repeat ? 'on' : ''} onClick={() => setRepeat(!repeat)} aria-pressed={repeat}>Loop</button>
            <button onClick={prev}>Prev</button>
            <button className="pp" onClick={toggle}>{playing ? 'Pause' : 'Play'}</button>
            <button onClick={() => next()}>Next</button>
            <button className={shuffle ? 'on' : ''} onClick={() => setShuffle(!shuffle)} aria-pressed={shuffle}>Mix</button>
          </div>
        </section>

        <section style={{ minWidth: 0 }}>
          {tab === 'Home' && <>
            <h2>Music Categories</h2>
            <div>{CATS.map((c) => <button key={c} className="chip" onClick={() => { setQ(c + ' songs'); search(c + ' songs'); }}>{c}</button>)}</div>
            {busy && <p className="mute">Searching...</p>}
            {!busy && !results.length && <p className="mute">Pick a category or search above. Pasting a song name plus artist works best.</p>}
            {results.map((t) => <Row key={t.id} t={t} extra={<button className="btn sm solid" onClick={() => playNow([t])}>Play</button>} />)}
          </>}
          {tab === 'Queue' && <>
            <h2>Queue ({queue.length})</h2>
            {queue.length > 0 && <button className="btn sm" onClick={() => { setQueue(track ? [track] : []); setIdx(0); }}>Clear others</button>}
            {!queue.length && <p className="mute">Your queue is empty. Add songs with Queue or Next.</p>}
            {queue.map((t, i) => <Row key={t.id + i} t={t} i={i} extra={<>
              <button className="btn sm solid" onClick={() => go(i)}>Play</button>
              {i > 0 && <button className="btn sm" onClick={() => { const n = [...queue]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setQueue(n); setIdx(idx === i ? i - 1 : idx === i - 1 ? i : idx); }}>Up</button>}
              <button className="btn sm" onClick={() => { setQueue(queue.filter((_, k) => k !== i)); if (i < idx) setIdx(idx - 1); }}>Remove</button></>} />)}
          </>}
          {tab === 'Liked' && <>
            <h2>Liked ({likes.length})</h2>
            {likes.length > 0 && <button className="btn sm solid" onClick={() => playNow(likes)}>Play all</button>}
            {!likes.length && <p className="mute">Tap Like on any song to keep it here.</p>}
            {likes.map((t) => <Row key={t.id} t={t} extra={<button className="btn sm solid" onClick={() => playNow(likes, likes.indexOf(t))}>Play</button>} />)}
          </>}
          {tab === 'Lists' && !open && <>
            <h2>Playlists ({lists.length})</h2>
            <button className="btn solid" onClick={() => setEdit({ name: '', cover: null })}>New playlist</button>
            <div className="grid" style={{ marginTop: 16 }}>{lists.map((p) => (
              <button key={p.id} className="pl" onClick={() => openList(p.id)}>
                <div className="cv" style={p.cover ? { backgroundImage: `url(${p.cover})` } : {}}>{!p.cover && p.name[0]?.toUpperCase()}</div>
                <b>{p.name}</b><br /><small>{p.count} songs</small>
              </button>))}</div>
            {!lists.length && <p className="mute">No playlists yet. Create one with your own cover.</p>}
          </>}
          {tab === 'Lists' && open && !open.error && <>
            <button className="btn sm" onClick={() => setOpen(null)}>Back</button>
            <h2 style={{ marginTop: 12 }}>{open.name}</h2>
            <div className="acts" style={{ justifyContent: 'flex-start', marginBottom: 8 }}>
              <button className="btn sm solid" onClick={() => open.tracks.length && playNow(open.tracks)}>Play all</button>
              <button className="btn sm" onClick={() => setEdit({ id: open.id, name: open.name, cover: open.cover })}>Edit</button>
              <button className="btn sm" onClick={async () => { if (confirm('Delete this playlist?')) { await api('/api/playlists/' + open.id, 'DELETE'); setOpen(null); loadLists(); } }}>Delete</button>
            </div>
            {!open.tracks.length && <p className="mute">Empty. Use the List button on any song to add it here.</p>}
            {open.tracks.map((t: T, i: number) => <Row key={t.row} t={t} extra={<>
              <button className="btn sm solid" onClick={() => playNow(open.tracks, i)}>Play</button>
              <button className="btn sm" onClick={async () => { await api(`/api/playlists/${open.id}/tracks?row=${t.row}`, 'DELETE'); openList(open.id); loadLists(); }}>Remove</button></>} />)}
          </>}
          {tab === 'Lyrics' && <>
            <h2>Lyrics</h2>
            {!track && <p className="mute">Play a song to see its lyrics.</p>}
            {track && !lyrics && <p className="mute">Finding lyrics...</p>}
            {lyrics && <Lyrics data={lyrics} cur={cur} />}
          </>}
          {tab === 'Stats' && <>
            <h2>Your Wrapped</h2>
            {['month', 'year', 'all'].map((r) => <button key={r} className={'chip' + (range === r ? ' on' : '')} onClick={() => setRange(r)}>{r === 'all' ? 'All time' : 'Last ' + r}</button>)}
            {stats && (stats.plays ? <>
              <div className="stats">
                <div className="stat"><div className="big">{stats.minutes}</div>minutes listened</div>
                <div className="stat"><div className="big">{stats.plays}</div>songs played</div>
                <div className="stat"><div className="big">{stats.streak}</div>day streak</div>
                <div className="stat"><div className="big">{stats.peakHour === null ? '-' : String(stats.peakHour).padStart(2, '0') + ':00'}</div>peak hour (UTC)</div>
              </div>
              <h3>Top songs</h3>{stats.tracks.map((t: any, i: number) => <p key={t.id}>{i + 1}. {t.title} <span className="mute">{t.plays}x</span></p>)}
              <h3>Top artists</h3>{stats.artists.map((a: any, i: number) => <p key={i}>{i + 1}. {a.artist} <span className="mute">{a.plays}x</span></p>)}
            </> : <p className="mute">Listen to songs for 30 seconds or more and your stats will show up here.</p>)}
          </>}
          {tab === 'Import' && <Import lists={lists} say={say} reload={loadLists} />}
        </section>
      </div>

      <div id="yt" />
      {pick && <div className="modal-bg" onClick={() => setPick(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: 0 }}>Add to playlist</h3>
        {lists.map((p) => <button key={p.id} className="btn" onClick={() => addToList(p.id)}>{p.name}</button>)}
        {!lists.length && <p className="mute">Create a playlist first in Lists.</p>}
      </div></div>}
      {edit && <Editor init={edit} close={() => setEdit(null)} saved={() => { setEdit(null); loadLists(); if (open) openList(open.id); }} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function Lyrics({ data, cur }: any) {
  if (!data.synced && !data.plain) return <p className="mute">No lyrics found for this song.</p>;
  if (!data.synced) return <div className="lyr"><p style={{ color: '#111', whiteSpace: 'pre-wrap' }}>{data.plain}</p></div>;
  const lines = data.synced.split('\n').map((l: string) => { const m = l.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/); return m ? { t: +m[1] * 60 + +m[2], s: m[3].trim() } : null; }).filter(Boolean);
  let a = 0; lines.forEach((l: any, i: number) => { if (l.t <= cur) a = i; });
  return <div className="lyr">{lines.slice(Math.max(0, a - 3), a + 8).map((l: any) => <p key={l.t} className={l === lines[a] ? 'a' : ''}>{l.s || '...'}</p>)}</div>;
}

function Editor({ init, close, saved }: any) {
  const [name, setName] = useState(init.name); const [cover, setCover] = useState<string | null>(init.cover);
  const file = async (f?: File) => { if (f?.type.startsWith('image/')) setCover(await toCover(f)); };
  useEffect(() => {
    const h = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files || [])[0]; if (f) { e.preventDefault(); file(f); } };
    window.addEventListener('paste', h); return () => window.removeEventListener('paste', h);
  }, []);
  const save = async () => {
    if (!name.trim()) return;
    init.id ? await api('/api/playlists/' + init.id, 'PATCH', { name, cover }) : await api('/api/playlists', 'POST', { name, cover });
    saved();
  };
  return <div className="modal-bg" onClick={close}><div className="modal" onClick={(e) => e.stopPropagation()}>
    <h3 style={{ margin: 0 }}>{init.id ? 'Edit playlist' : 'New playlist'}</h3>
    <input placeholder="Playlist name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
    <label className="cover" style={cover ? { backgroundImage: `url(${cover})` } : {}} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); file(e.dataTransfer.files[0]); }}>
      {!cover && 'Drop an image, paste with Ctrl+V, or click'}
      <input type="file" accept="image/*" hidden onChange={(e) => file(e.target.files?.[0])} />
    </label>
    {cover && <button className="btn sm" onClick={() => setCover(null)}>Remove cover</button>}
    <button className="btn solid" onClick={save}>Save</button>
  </div></div>;
}

function Import({ lists, say, reload }: any) {
  const [url, setUrl] = useState(''); const [target, setTarget] = useState('new');
  const [p, setP] = useState<any>(null); const [miss, setMiss] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true); setMiss([]); setP(null);
    const d = await api('/api/import/spotify', 'POST', { url });
    if (d.error) { setBusy(false); return say(d.error); }
    const id = target === 'new' ? (await api('/api/playlists', 'POST', { name: d.name })).id : +target;
    let done = 0; const m: string[] = [];
    for (let i = 0; i < d.tracks.length; i += 5) {
      const r = await api('/api/import/match', 'POST', { playlistId: id, tracks: d.tracks.slice(i, i + 5) });
      m.push(...(r.missed || [])); done = Math.min(i + 5, d.tracks.length); setP({ done, total: d.tracks.length });
    }
    setMiss(m); setBusy(false); reload(); say('Import finished');
  }
  return <>
    <h2>Import from Spotify</h2>
    <p className="mute">Paste a public Spotify playlist link. Each song is matched to YouTube.</p>
    <input style={{ width: '100%', border: '2px solid #111', borderRadius: 999, padding: '11px 16px', background: 'transparent' }} placeholder="https://open.spotify.com/playlist/..." value={url} onChange={(e) => setUrl(e.target.value)} />
    <p><select value={target} onChange={(e) => setTarget(e.target.value)} style={{ padding: 8, borderRadius: 12 }}>
      <option value="new">Create a new playlist</option>{lists.map((l: any) => <option key={l.id} value={l.id}>Add to: {l.name}</option>)}</select></p>
    <button className="btn solid" disabled={busy || !url} onClick={run}>{busy ? 'Importing...' : 'Import'}</button>
    {p && <><div className="bar" style={{ marginTop: 14 }}><i style={{ width: (p.done / p.total) * 100 + '%' }} /></div><p className="mute">{p.done} / {p.total} songs</p></>}
    {miss.length > 0 && <><h3>Could not match ({miss.length})</h3>{miss.map((m) => <p key={m} className="mute">{m}</p>)}</>}
  </>;
}
