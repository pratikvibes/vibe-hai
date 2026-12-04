'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { SkelRows } from './Rows';
import { useApp } from './AppProvider';
import { api, MAX_LIST, type T } from '@/lib/types';

/* ---------- Dialog = smart drop-down ----------
   Every pop-up opens as a drop-down right under the button that opened it. It flips above
   when there is no room below, slides sideways to stay on screen, shrinks + scrolls if the
   screen is short, grows out of the button (animated), and closes with a short fade. */
let anchor: { l: number; t: number; r: number; b: number } | null = null;
if (typeof document !== 'undefined' && !(window as any).__vhAnchor) {
  (window as any).__vhAnchor = true;
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement | null)?.closest?.('button,[role="button"],a') as HTMLElement | null;
    if (!el || el.closest('.dd')) return; // clicks inside an open drop-down keep the original spot
    const r = el.getBoundingClientRect();
    anchor = r.width || r.height ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
  }, true);
}

const GAP = 4, EDGE = 8;
/* The desktop UI runs under html{zoom:.9}. getBoundingClientRect() and window.inner* are in screen pixels, but
   left/top on a fixed box are scaled by the zoom, so using them raw puts pop-ups too far left/up. Divide by this. */
export const pageZoom = () => { const z = parseFloat(getComputedStyle(document.documentElement).zoom); return z > 0 ? z : 1; };
export function Dialog({ onClose, title, children, wide, small, pop }: any) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number; origin: string; up: boolean } | null>(null);
  const [out, setOut] = useState(false);
  const a = useRef(anchor); // spot captured when this drop-down opened

  const close = useCallback(() => { if (out) return; setOut(true); setTimeout(onClose, 130); }, [onClose, out]);

  const place = useCallback(() => {
    const el = box.current; if (!el) return;
    const z = pageZoom();
    const vw = window.innerWidth / z, vh = window.innerHeight / z;
    const w = el.offsetWidth, h = el.scrollHeight; // h = the height the content really needs
    const an = a.current && { l: a.current.l / z, t: a.current.t / z, r: a.current.r / z, b: a.current.b / z };
    let next: { left: number; top: number; maxH: number; origin: string; up: boolean };
    if (!an) { // no button to hang from: drop from the top centre
      const top = Math.max(EDGE, Math.min(80, vh - h - EDGE));
      next = { left: Math.max(EDGE, (vw - w) / 2), top, maxH: vh - top - EDGE, origin: '50% 0', up: false };
    } else {
      const below = vh - an.b - GAP - EDGE, above = an.t - GAP - EDGE;
      let top: number, up = false;
      if (h <= below) top = an.b + GAP;                                  // fits under the button
      else if (h <= above) { top = an.t - GAP - h; up = true; }          // fits above the button
      else top = Math.max(EDGE, Math.min(an.b + GAP, vh - h - EDGE));    // neither: slide up just enough to fit, no squeezing / scrolling
      let left = an.l; if (left + w > vw - EDGE) left = an.r - w;        // line up with the right edge instead
      left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
      const ox = Math.max(0, Math.min(w, (an.l + an.r) / 2 - left));
      next = { left, top, maxH: Math.max(120, vh - top - EDGE), origin: `${ox}px ${up ? '100%' : '0'}`, up };
    }
    setPos((p) => p && p.left === next.left && p.top === next.top && p.maxH === next.maxH && p.up === next.up ? p : next);
  }, []);

  useLayoutEffect(() => { place(); }, [place]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const scroll = (e: Event) => { const t = e.target as HTMLElement; if (box.current?.contains(t as Node) || t?.classList?.contains?.('lyr')) return; close(); };
    window.addEventListener('keydown', key); window.addEventListener('resize', place); window.addEventListener('scroll', scroll, true);
    // content that grows or shrinks (a link box opening, a collaborator added) re-places the box every frame, so it moves smoothly with it
    let ro: ResizeObserver | undefined, raf = 0;
    if (box.current && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); }); ro.observe(box.current); }
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true); ro?.disconnect(); cancelAnimationFrame(raf); };
  }, [close, place]);

  if (typeof document === 'undefined') return null;
  // Rendered in <body>: inside a page, an animated / scrolling ancestor would otherwise shift a fixed box away from its button.
  return createPortal(
    <div className="scrim" onMouseDown={close}>
      <div ref={box} className={'dialog dd' + (wide ? ' wide' : '') + (small ? ' sm' : '') + (pop ? ' pop' : '') + (out ? ' out' : '') + (pos?.up ? ' up' : '')} role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}
        style={pos ? { left: pos.left, top: pos.top, maxHeight: pos.maxH, transformOrigin: pos.origin } : { left: 0, top: 0, visibility: 'hidden' }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Playlist editor ---------- */
async function toCover(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 360;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 360, 360);
  return c.toDataURL('image/jpeg', 0.82);
}

function useEditor(init: any, saved: (r: any) => void) {
  const [name, setName] = useState(init.name);
  const [cover, setCover] = useState<string | null>(init.cover);
  const [over, setOver] = useState(false);
  const file = async (f?: File) => { if (f?.type.startsWith('image/')) setCover(await toCover(f)); };
  useEffect(() => {
    const h = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files || [])[0]; if (f) { e.preventDefault(); file(f); } };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, []);
  const save = async () => {
    if (!name.trim()) return;
    const r = init.id ? await api('/api/playlists/' + init.id, 'PATCH', { name, cover }) : await api('/api/playlists', 'POST', { name, cover });
    saved(r);
  };
  return { name, setName, cover, setCover, over, setOver, file, save };
}

function EditorFields({ e, autoFocus = true }: { e: ReturnType<typeof useEditor>; autoFocus?: boolean }) {
  const { name, setName, cover, over, setOver, file, save } = e;
  return (
    <>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(ev) => setName(ev.target.value)} maxLength={60} autoFocus={autoFocus} onKeyDown={(ev) => { if (ev.key === 'Enter') save(); }} />
      </label>
      <label
        className={'dropzone' + (over ? ' over' : '') + (cover ? ' has' : '')}
        style={cover ? { backgroundImage: `url("${cover}")` } : undefined}
        onDragOver={(ev) => { ev.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(ev) => { ev.preventDefault(); setOver(false); file(ev.dataTransfer.files[0]); }}
      >
        {!cover && <><Icon n="image" size={28} /><span>Drop an image here, paste it with Ctrl+V, or click to choose one.</span></>}
        {cover && <span className="chg">Change</span>}
        <input type="file" accept="image/*" hidden onChange={(ev) => file(ev.target.files?.[0])} />
      </label>
    </>
  );
}

export function Editor({ init, close, saved }: any) {
  const e = useEditor(init, saved);
  return (
    <Dialog wide onClose={close} title={init.id ? 'Edit playlist' : 'New playlist'}>
      <h3 className="dlg-title">{init.id ? 'Edit playlist' : 'New playlist'}</h3>
      <EditorFields e={e} />
      <div className="dlg-actions">
        {e.cover && <button className="btn" onClick={() => e.setCover(null)}>Remove cover</button>}
        <button className="btn" onClick={close}>Cancel</button>
        <button className="btn solid" onClick={e.save} disabled={!e.name.trim()}>Save</button>
      </div>
    </Dialog>
  );
}

/* the same editor as a page: phones use it, and the URLs also work on desktop */
export function EditorPage({ init, close, saved, heading }: any) {
  const e = useEditor(init, saved);
  return (
    <div className="edpage">
      <div className="edbar">
        <button className="btn ghost" onClick={close}>Cancel</button>
        <h1>{heading}</h1>
        <button className="btn ghost save" onClick={e.save} disabled={!e.name.trim()}>Save</button>
      </div>
      <div className="edbody">
        <EditorFields e={e} autoFocus={false} />
        {e.cover && <button className="btn ghost" onClick={() => e.setCover(null)}>Remove cover</button>}
      </div>
    </div>
  );
}

/* ---------- Spotify import ---------- */
/** Turn pasted text or an Exportify CSV into songs. Lines look like "Artist - Title" (or just a title). */
function parseSongs(text: string): { title: string; artist: string }[] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  const clean = text.replace(/^﻿/, '');
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (q) { if (c === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && clean[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows[0] || []).map((h) => h.trim().toLowerCase());
  const ti = head.findIndex((h) => h === 'track name' || h === 'title' || h === 'name' || h === 'song');
  const ai = head.findIndex((h) => h.startsWith('artist'));
  if (ti >= 0 && ai >= 0) { // Exportify / similar CSV
    return rows.slice(1).map((r) => ({ title: (r[ti] || '').trim(), artist: (r[ai] || '').split(/;|,/)[0].trim() })).filter((x) => x.title);
  }
  return clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: l };
  });
}

export function Import({ lists, say, reload }: any) {
  const [mode, setMode] = useState<'link' | 'paste'>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState(''); const [fname, setFname] = useState('');   // fname = uploaded file's name, used as the playlist name
  const [target, setTarget] = useState('new');
  const [p, setP] = useState<any>(null);
  const [miss, setMiss] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneId, setDoneId] = useState<number | null>(null);
  const stop = useRef(false);

  const onFile = async (f?: File | null) => { if (f) { setText(await f.text()); setFname(f.name.replace(/\.(csv|txt)$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)); setMode('paste'); } };

  async function run() {
    setBusy(true); setMiss([]); setP(null); setDoneId(null); setNote(''); stop.current = false;
    let name = 'Imported songs', list: { title: string; artist: string }[] = [], partial = false, cover: string | null = null;
    if (mode === 'link') {
      const d = await api('/api/import/spotify', 'POST', { url });
      if (d.error) { setBusy(false); return say(d.error); }
      name = d.name; list = d.tracks; partial = !!d.partial;
      // Spotify's playlist picture, squared and shrunk to our 360px cover size (same as a cover you upload yourself)
      if (d.cover) { try { cover = await toCover(await (await fetch(d.cover)).blob()); } catch { cover = null; } }
    } else {
      list = parseSongs(text);
      if (!list.length) { setBusy(false); return say('No songs found in that text'); }
      if (fname) name = fname; // an Exportify file is named after its playlist
    }
    const room = target === 'new' ? MAX_LIST : Math.max(0, MAX_LIST - (lists.find((l: any) => l.id === +target)?.count || 0));
    const tracks = list.slice(0, room);
    const m: string[] = list.length > room ? [`${list.length - room} songs skipped: a playlist holds ${MAX_LIST} songs at most`] : [];
    if (!tracks.length) { setBusy(false); return say(`That playlist is already full (${MAX_LIST} songs)`); }
    if (partial) setNote(`Spotify's link only shared the first ${list.length} songs. To get every song, use "Paste a song list" (export your playlist as CSV with Exportify) since Spotify no longer lets apps read the full song list of a playlist from its link.`);
    const created = target === 'new' ? await api('/api/playlists', 'POST', { name: name === 'Imported songs' ? 'Imported songs' : name, cover }) : null;
    if (created && !created.id) { setBusy(false); return say(created.error || 'Could not create the playlist'); }
    const id = created ? created.id : +target;
    setP({ done: 0, total: tracks.length });
    for (let i = 0; i < tracks.length; i += 5) {
      if (stop.current) break;
      const batch = tracks.slice(i, i + 5);
      let r = await api('/api/import/match', 'POST', { playlistId: id, tracks: batch });
      if (r.error && !r.missed) { await new Promise((ok) => setTimeout(ok, 1200)); r = await api('/api/import/match', 'POST', { playlistId: id, tracks: batch }); } // one retry; a hiccup must not drop 5 songs
      if (r.error && !r.missed) m.push(...batch.map((t) => `${t.artist ? t.artist + ' - ' : ''}${t.title} (network problem)`));
      else m.push(...(r.missed || []));
      setP({ done: Math.min(i + 5, tracks.length), total: tracks.length });
      if (r.full) break;
    }
    setMiss(m); setBusy(false); setDoneId(id); reload(); say(stop.current ? 'Import stopped. Songs so far are saved' : target === 'new' ? `Imported "${name}"` : 'Import finished');
  }

  const pct = p ? (p.done / p.total) * 100 : 0;
  const ready = mode === 'link' ? !!url.trim() : !!text.trim();
  return (
    <div className="import">
      <p className="sub">Bring a playlist over. Each song is matched to a YouTube video you can play here.</p>
      <div className="chips" role="tablist" aria-label="Import method">
        <button className={'chip' + (mode === 'link' ? ' on' : '')} role="tab" aria-selected={mode === 'link'} onClick={() => setMode('link')}>Spotify link</button>
        <button className={'chip' + (mode === 'paste' ? ' on' : '')} role="tab" aria-selected={mode === 'paste'} onClick={() => setMode('paste')}>Paste a song list</button>
      </div>
      <section className="step"><span className="stepn">01</span>
        {mode === 'link' ? (
          <label className="field">
            <span>Playlist link</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://open.spotify.com/playlist/..." inputMode="url" autoCapitalize="none" spellCheck={false} />
            <small>Public playlists only &middot; up to {MAX_LIST} songs &middot; Spotify&apos;s link shares only the first 100. Have more? Use &ldquo;Paste a song list&rdquo; with an Exportify CSV.</small>
          </label>
        ) : (
          <label className="field">
            <span>Songs (one per line, &ldquo;Artist - Title&rdquo;) or a CSV file</span>
            <textarea className="paste" rows={8} value={text} onChange={(e) => { setText(e.target.value); setFname(''); }} placeholder={'Arijit Singh - Tum Hi Ho\nThe Weeknd - Blinding Lights'} spellCheck={false} />
            <small>{text.trim() ? `${parseSongs(text).length} songs found` : 'Tip: export your Spotify playlist with Exportify (exportify.net) and upload the CSV here. All 400 songs work.'}</small>
            <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Upload a CSV or text file" />
          </label>
        )}
      </section>
      <section className="step"><span className="stepn">02</span>
        <label className="field">
          <span>Save songs to</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="new">A new playlist</option>
            {lists.map((l: any) => <option key={l.id} value={l.id} disabled={l.count >= MAX_LIST}>{l.name} ({l.count}/{MAX_LIST})</option>)}
          </select>
        </label>
      </section>
      <section className="step"><span className="stepn">03</span>
        <div className="step-b">
          <button className="btn solid wide-sm" disabled={busy || !ready} onClick={run}>{busy ? 'Importing' : 'Import playlist'}</button>
          {busy && p && <button className="btn" onClick={() => { stop.current = true; }}>Stop</button>}
          {p && (
            <div className="prog" aria-live="polite">
              <div className="meter"><i style={{ width: pct + '%' }} /></div>
              <p className="mute"><b className="pxn">{p.done} / {p.total}</b> songs matched{busy && p.total > 50 ? ' · big playlists take a few minutes, keep this page open' : ''}</p>
            </div>
          )}
          {doneId && !busy && <Link className="btn" href={'/playlist/' + doneId}>Open playlist</Link>}
        </div>
      </section>
      {note && <p className="warn small" role="status">{note}</p>}
      {miss.length > 0 && (
        <details className="missed">
          <summary>Could not match {miss.length} {miss.length === 1 ? 'song' : 'songs'}</summary>
          {miss.map((m, i) => <p key={m + i}>{m}</p>)}
        </details>
      )}
    </div>
  );
}

/* ---------- Wrapped stats ---------- */
function useCount(to: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return v;
}
function Num({ to, label }: { to: number; label: string }) {
  const v = useCount(to);
  return <div className="cell"><div className="big">{v}</div><p>{label}</p></div>;
}

export function Stats({ stats }: any) {
  const max = Math.max(1, ...(stats.tracks || []).map((t: any) => t.plays));
  const peak = stats.peakHour === null ? null : new Date(Date.UTC(2020, 0, 1, stats.peakHour)).getHours();
  const peakLabel = peak === null ? '-' : `${peak % 12 || 12}${peak < 12 ? 'am' : 'pm'}`;
  return (
    <div className="wrapped">
      <div className="cells">
        <Num to={stats.minutes} label="minutes listened" />
        <Num to={stats.plays} label="songs played" />
        <Num to={stats.streak} label={stats.streak === 1 ? 'day streak' : 'days streak'} />
        <div className="cell"><div className="big">{peakLabel}</div><p>busiest hour</p></div>
      </div>
      <div className="split">
        <div>
          <h3>Top songs</h3>
          {stats.tracks.map((t: any, i: number) => (
            <div className="rank" key={t.id}>
              <span className="n">{String(i + 1).padStart(2, '0')}</span>
              <div><b>{t.title}</b><i style={{ ['--w' as any]: (t.plays / max) * 100 + '%', ['--d' as any]: i * 90 + 'ms' }} /></div>
              <span className="x">{t.plays}x</span>
            </div>
          ))}
        </div>
        <div>
          <h3>Top artists</h3>
          {stats.artists.map((a: any, i: number) => (
            <div className="rank" key={i}>
              <span className="n">{String(i + 1).padStart(2, '0')}</span>
              <div><b>{a.artist}</b></div>
              <span className="x">{a.plays}x</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}


/* ---------- "Let's find something for your playlist" (live search + Add) ---------- */
export function AddSongs({ playlistId, full, have, onAdd, compact = false }: { playlistId: number; full: boolean; have: Set<string>; onAdd: (t: T) => Promise<void>; compact?: boolean }) {
  const { openMenu } = useApp();
  const [q, setQ] = useState(''); const [res, setRes] = useState<T[]>([]); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const text = q.trim();
    if (!text) { setRes([]); setBusy(false); return; }
    let live = true; setBusy(true);
    const h = setTimeout(async () => { const d = await api('/api/search?q=' + encodeURIComponent(text)); if (live) { setBusy(false); setRes(d.tracks || []); } }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [q, playlistId]);
  return (
    <section className={'addsongs' + (compact ? ' compact' : '')} id="add-songs">
      {!compact && <h2 className="sec">Let&apos;s find something for your playlist</h2>}
      <label className="sbox slim"><Icon n="search" size={20} /><input autoFocus={compact} placeholder="Search for songs" value={q} onChange={(e) => setQ(e.target.value)} disabled={full} aria-label="Search songs to add" />{q && <button type="button" className="ib bare" onClick={() => setQ('')} aria-label="Clear"><Icon n="x" size={16} /></button>}</label>
      {full && <p className="mute pad">This playlist is full ({MAX_LIST} songs max).</p>}
      {busy && !res.length && <SkelRows n={4} label="Searching" />}
      {res.map((t) => (
        <div className="arow" key={t.id} onContextMenu={(e) => openMenu(t, 0, 'search', e)}>
          <img src={t.thumb} alt="" loading="lazy" />
          <div className="info"><b>{t.title}</b><span>{t.artist}</span></div>
          <button className="btn sm" disabled={full || have.has(t.id)} onClick={() => onAdd(t)}>{have.has(t.id) ? 'Added' : 'Add'}</button>
        </div>
      ))}
    </section>
  );
}