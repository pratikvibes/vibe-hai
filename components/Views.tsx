'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from './Icon';
import { api, MAX_LIST, type T } from '@/lib/types';

/* ---------- Dialog = smart drop-down (desktop) / bottom sheet (phone) ---------- */
let anchor: { l: number; t: number; r: number; b: number } | null = null;
if (typeof document !== 'undefined' && !(window as any).__vhAnchor) {
  (window as any).__vhAnchor = true;
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement | null)?.closest?.('button,[role="button"],a') as HTMLElement | null;
    if (!el || el.closest('.dd')) return;
    const r = el.getBoundingClientRect();
    anchor = r.width || r.height ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
  }, true);
}

const GAP = 6, EDGE = 8;
export function Dialog({ onClose, title, children, wide }: any) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number; origin: string; up: boolean } | null>(null);
  const [out, setOut] = useState(false);
  const a = useRef(anchor);

  useEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    return () => { opener.current?.focus?.(); };
  }, []);

  const close = useCallback(() => { if (out) return; setOut(true); setTimeout(onClose, 130); }, [onClose, out]);

  const place = useCallback(() => {
    const el = box.current; if (!el) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = el.offsetWidth, h = el.scrollHeight;
    const an = a.current;
    if (!an) {
      const top = Math.max(EDGE, Math.min(80, vh - h - EDGE));
      return setPos({ left: Math.max(EDGE, (vw - w) / 2), top, maxH: vh - top - EDGE, origin: '50% 0', up: false });
    }
    const below = vh - an.b - GAP - EDGE, above = an.t - GAP - EDGE;
    const up = h > below && above > below;
    const room = Math.max(120, up ? above : below);
    const hh = Math.min(h, room);
    let left = an.l; if (left + w > vw - EDGE) left = an.r - w;
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
    const top = up ? an.t - GAP - hh : an.b + GAP;
    const ox = Math.max(0, Math.min(w, (an.l + an.r) / 2 - left));
    setPos({ left, top, maxH: room, origin: `${ox}px ${up ? '100%' : '0'}`, up });
  }, []);

  useLayoutEffect(() => { place(); }, [place]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const scroll = (e: Event) => { const t = e.target as HTMLElement; if (box.current?.contains(t as Node) || t?.classList?.contains?.('lyr')) return; close(); };
    window.addEventListener('keydown', key); window.addEventListener('resize', place); window.addEventListener('scroll', scroll, true);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true); };
  }, [close, place]);

  return (
    <div className="scrim" onMouseDown={close}>
      <div ref={box} className={'dialog dd' + (wide ? ' wide' : '') + (out ? ' out' : '') + (pos?.up ? ' up' : '')} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}
        style={pos ? { left: pos.left, top: pos.top, maxHeight: pos.maxH, transformOrigin: pos.origin } : { left: 0, top: 0, visibility: 'hidden' }}>
        {children}
      </div>
    </div>
  );
}

/* ---------- Playlist editor ---------- */
async function toCover(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 360;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 360, 360);
  return c.toDataURL('image/jpeg', 0.82);
}

export function EditorFields({ init, close, saved, asPage = false }: any) {
  const [name, setName] = useState(init.name || '');
  const [cover, setCover] = useState<string | null>(init.cover || null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = async (f?: File) => { if (f?.type.startsWith('image/')) setCover(await toCover(f)); };
  useEffect(() => {
    const h = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files || [])[0]; if (f) { e.preventDefault(); file(f); } };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, []);
  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    let outId = init.id;
    if (init.id) {
      await api('/api/playlists/' + init.id, 'PATCH', { name, cover });
    } else {
      const d = await api('/api/playlists', 'POST', { name, cover });
      outId = d.id;
    }
    setBusy(false);
    saved(outId);
  };
  return (
    <>
      {!asPage && <h3 className="dlg-title">{init.id ? 'Edit playlist' : 'New playlist'}</h3>}
      <label className={'dropzone' + (over ? ' over' : '') + (cover ? ' has' : '')}
        style={cover ? { backgroundImage: `url("${cover}")` } : undefined}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); file(e.dataTransfer.files[0]); }}
      >
        {!cover && <><Icon n="image" size={28} /><span>Drop an image, paste with Ctrl+V, or click.</span></>}
        {cover && <span className="dz-chip">Change</span>}
        <input type="file" accept="image/*" hidden onChange={(e) => file(e.target.files?.[0])} />
      </label>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus={!asPage} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      </label>
      <div className="dlg-actions">
        {cover && <button type="button" className="btn ghost" onClick={() => setCover(null)}>Remove cover</button>}
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <button type="button" className="btn solid" onClick={save} disabled={!name.trim() || busy}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </>
  );
}

export function Editor({ init, close, saved }: any) {
  return (
    <Dialog wide onClose={close} title={init.id ? 'Edit playlist' : 'New playlist'}>
      <EditorFields init={init} close={close} saved={saved} />
    </Dialog>
  );
}

/* ---------- Spotify import ---------- */
export function Import({ lists, say, reload }: any) {
  const [url, setUrl] = useState('');
  const [target, setTarget] = useState('new');
  const [p, setP] = useState<any>(null);
  const [miss, setMiss] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [doneId, setDoneId] = useState<number | null>(null);

  async function run() {
    setBusy(true); setMiss([]); setP(null); setDoneId(null);
    const d = await api('/api/import/spotify', 'POST', { url });
    if (d.error) { setBusy(false); return say(d.error); }
    const room = target === 'new' ? MAX_LIST : Math.max(0, MAX_LIST - (lists.find((l: any) => l.id === +target)?.count || 0));
    const tracks = d.tracks.slice(0, room);
    const m: string[] = d.tracks.length > room ? [`${d.tracks.length - room} songs skipped: a playlist holds ${MAX_LIST} songs at most`] : [];
    if (!tracks.length) { setBusy(false); return say(`That playlist is already full (${MAX_LIST} songs)`); }
    const id = target === 'new' ? (await api('/api/playlists', 'POST', { name: d.name })).id : +target;
    setP({ done: 0, total: tracks.length });
    for (let i = 0; i < tracks.length; i += 5) {
      const r = await api('/api/import/match', 'POST', { playlistId: id, tracks: tracks.slice(i, i + 5) });
      m.push(...(r.missed || []));
      setP({ done: Math.min(i + 5, tracks.length), total: tracks.length });
      if (r.full) break;
    }
    setMiss(m); setBusy(false); setDoneId(id); reload(); say('Import finished');
  }

  const pct = p ? (p.done / p.total) * 100 : 0;
  return (
    <div className="import">
      <p className="sub">Public playlists only &middot; up to {MAX_LIST} songs &middot; Spotify&apos;s embed shows about the first 100.</p>
      <div className="import-step">
        <span className="import-step-k">1. Link</span>
        <label className="field">
          <span>Playlist link</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://open.spotify.com/playlist/..." inputMode="url" />
        </label>
      </div>
      <div className="import-step">
        <span className="import-step-k">2. Destination</span>
        <label className="field">
          <span>Save songs to</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="new">A new playlist</option>
            {lists.map((l: any) => <option key={l.id} value={l.id} disabled={l.count >= MAX_LIST}>{l.name} ({l.count}/{MAX_LIST})</option>)}
          </select>
        </label>
      </div>
      <div className="import-step">
        <span className="import-step-k">3. Import</span>
        <div className="bar-actions" style={{ marginBottom: 0 }}>
          <button className="btn solid" disabled={busy || !url.trim()} onClick={run}>{busy ? 'Importing...' : 'Import playlist'}</button>
          {doneId && !busy && <Link className="btn" href={`/playlist/${doneId}`}>Open playlist</Link>}
        </div>
        {p && (
          <div className="prog">
            <div className="meter"><i style={{ width: pct + '%' }} /></div>
            <p>{p.done} of {p.total} songs matched</p>
          </div>
        )}
      </div>
      {miss.length > 0 && (
        <details className="missed">
          <summary>Could not match {miss.length} {miss.length === 1 ? 'song' : 'songs'}</summary>
          {miss.map((m, idx) => <p key={idx}>{m}</p>)}
        </details>
      )}
    </div>
  );
}

/* ---------- Wrapped stats ---------- */
function useCount(to: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setV(to);
      return;
    }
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
export function AddSongs({ playlistId, full, have, onAdd }: { playlistId: number; full: boolean; have: Set<string>; onAdd: (t: T) => Promise<void> }) {
  const [q, setQ] = useState(''); const [res, setRes] = useState<T[]>([]); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const text = q.trim();
    if (!text) { setRes([]); setBusy(false); return; }
    let live = true; setBusy(true);
    const h = setTimeout(async () => { const d = await api('/api/search?q=' + encodeURIComponent(text)); if (live) { setBusy(false); setRes(d.tracks || []); } }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [q, playlistId]);
  return (
    <section className="addsongs" id="add-songs">
      <h2 className="sec">Let&apos;s find something for your playlist</h2>
      <label className="sbox slim"><Icon n="search" size={20} /><input placeholder="Search for songs" value={q} onChange={(e) => setQ(e.target.value)} disabled={full} aria-label="Search songs to add" />{q && <button type="button" className="ib bare" onClick={() => setQ('')} aria-label="Clear"><Icon n="x" size={16} /></button>}</label>
      {full && <p className="mute pad">This playlist is full ({MAX_LIST} songs max).</p>}
      {busy && !res.length && <p className="mute pad">Searching...</p>}
      {res.map((t) => (
        <div className="arow" key={t.id}>
          <img src={t.thumb} alt="" width={44} height={44} loading="lazy" />
          <div className="info"><b>{t.title}</b><span>{t.artist}</span></div>
          <button className="btn sm" disabled={full || have.has(t.id)} onClick={() => onAdd(t)}>{have.has(t.id) ? 'Added' : 'Add'}</button>
        </div>
      ))}
    </section>
  );
}
