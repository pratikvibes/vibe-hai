'use client';
import { useEffect, useState } from 'react';
import Icon from './Icon';
import { api, MAX_LIST, type T } from '@/lib/types';

/* ---------- Dialog (centered on desktop, bottom sheet on phones) ---------- */
export function Dialog({ onClose, title, children }: any) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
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

export function Editor({ init, close, saved }: any) {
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
    init.id ? await api('/api/playlists/' + init.id, 'PATCH', { name, cover }) : await api('/api/playlists', 'POST', { name, cover });
    saved();
  };
  return (
    <Dialog onClose={close} title={init.id ? 'Edit playlist' : 'New playlist'}>
      <h3 className="dlg-title">{init.id ? 'Edit playlist' : 'New playlist'}</h3>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      </label>
      <label
        className={'dropzone' + (over ? ' over' : '') + (cover ? ' has' : '')}
        style={cover ? { backgroundImage: `url("${cover}")` } : undefined}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); file(e.dataTransfer.files[0]); }}
      >
        {!cover && <><Icon n="image" size={28} /><span>Drop an image here, paste it with Ctrl+V, or click to choose one.</span></>}
        <input type="file" accept="image/*" hidden onChange={(e) => file(e.target.files?.[0])} />
      </label>
      <div className="dlg-actions">
        {cover && <button className="btn" onClick={() => setCover(null)}>Remove cover</button>}
        <button className="btn" onClick={close}>Cancel</button>
        <button className="btn solid" onClick={save} disabled={!name.trim()}>Save</button>
      </div>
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

  async function run() {
    setBusy(true); setMiss([]); setP(null);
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
    setMiss(m); setBusy(false); reload(); say('Import finished');
  }

  const pct = p ? (p.done / p.total) * 100 : 0;
  return (
    <div className="import">
      <p className="sub">Paste a public Spotify playlist link. Each song is matched to a YouTube video you can play here.</p>
      <label className="field">
        <span>Playlist link</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://open.spotify.com/playlist/..." inputMode="url" />
      </label>
      <label className="field">
        <span>Save songs to</span>
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="new">A new playlist</option>
          {lists.map((l: any) => <option key={l.id} value={l.id} disabled={l.count >= MAX_LIST}>{l.name} ({l.count}/{MAX_LIST})</option>)}
        </select>
      </label>
      <button className="btn solid" disabled={busy || !url.trim()} onClick={run}>{busy ? 'Importing' : 'Import playlist'}</button>
      {p && (
        <div className="prog">
          <div className="meter"><i style={{ width: pct + '%' }} /></div>
          <p className="mute">{p.done} of {p.total} songs matched</p>
        </div>
      )}
      {miss.length > 0 && (
        <div className="missed">
          <h3>Could not match {miss.length} {miss.length === 1 ? 'song' : 'songs'}</h3>
          {miss.map((m) => <p key={m}>{m}</p>)}
        </div>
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
              <span className="n">{i + 1}</span>
              <div><b>{t.title}</b><i style={{ ['--w' as any]: (t.plays / max) * 100 + '%', ['--d' as any]: i * 90 + 'ms' }} /></div>
              <span className="x">{t.plays}x</span>
            </div>
          ))}
        </div>
        <div>
          <h3>Top artists</h3>
          {stats.artists.map((a: any, i: number) => (
            <div className="rank" key={i}>
              <span className="n">{i + 1}</span>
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
          <img src={t.thumb} alt="" loading="lazy" />
          <div className="info"><b>{t.title}</b><span>{t.artist}</span></div>
          <button className="btn sm" disabled={full || have.has(t.id)} onClick={() => onAdd(t)}>{have.has(t.id) ? 'Added' : 'Add'}</button>
        </div>
      ))}
    </section>
  );
}
