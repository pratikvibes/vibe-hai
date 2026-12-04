import type { CSSProperties } from 'react';

/* Loading skeletons: one place for every "something is on its way" state.
   They reuse the real layout classes (.cards, .quick, .cells, .dock ...) so the page does not jump
   when the data arrives. Pure markup: safe to use from server files (loading.tsx) and client code.
   All shimmer comes from the .sk class in globals.css (and stops for "reduce motion"). */

const vi = (i: number, max = 8): CSSProperties => ({ ['--i' as any]: Math.min(i, max) });
const w = (pct: number): CSSProperties => ({ width: pct + '%' });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Song rows (playlist, search, liked, queue, add-songs). */
export function SkelRows({ n = 8, label = 'Loading' }: { n?: number; label?: string }) {
  return (
    <div className="skel-list" aria-busy="true">
      <span className="vh" role="status">{label}</span>
      {range(n).map((i) => (
        <div className="skel-row" key={i} style={vi(i)}>
          <i className="sk sq" />
          <div><i className="sk l1" style={w(60 - (i % 3) * 10)} /><i className="sk l2" style={w(28 + (i % 4) * 4)} /></div>
        </div>
      ))}
    </div>
  );
}

/** Playlist / Liked Songs header. */
export function SkelHero() {
  return (
    <div className="hero skel-hero" aria-hidden="true">
      <i className="sk cvbox" />
      <div className="hero-t"><i className="sk l2" style={w(18)} /><i className="sk l3" style={w(60)} /><i className="sk l2" style={w(40)} /></div>
    </div>
  );
}

/** Grid of cover cards (Library, Jump back in). */
export function SkelCards({ n = 8, snap = false }: { n?: number; snap?: boolean }) {
  return (
    <div className={'cards' + (snap ? ' snap' : '')} aria-hidden="true">
      {range(n).map((i) => (
        <div className="card skel-card" key={i} style={vi(i)}>
          <i className="sk art-sk" /><i className="sk l1" style={w(72)} /><i className="sk l2" style={w(44)} />
        </div>
      ))}
    </div>
  );
}

/** Home page quick-access tiles. */
export function SkelQuick({ n = 6 }: { n?: number }) {
  return (
    <div className="quick" aria-hidden="true">
      {range(n).map((i) => <div className="skel-tile" key={i}><i className="sk tile-sq" /><i className="sk l1" style={w(50 + (i % 3) * 10)} /></div>)}
    </div>
  );
}

/** Chips row. */
export function SkelChips({ n = 6 }: { n?: number }) {
  return <div className="chips skel-chips" aria-hidden="true">{range(n).map((i) => <i className="sk chip-sk" key={i} style={{ width: 70 + ((i * 17) % 40) }} />)}</div>;
}

/** Left "Your Library" list. */
export function SkelLib({ n = 5 }: { n?: number }) {
  return (
    <div className="lib-sk" aria-busy="true">
      <span className="vh" role="status">Loading your library</span>
      {range(n).map((i) => (
        <div className="lib-i skel" key={i}>
          <i className="sk sq48" />
          <div><i className="sk l1" style={w(64 - (i % 3) * 12)} /><i className="sk l2" style={w(40)} /></div>
        </div>
      ))}
    </div>
  );
}

/** Home page body. */
export function SkelHome() {
  return (
    <div aria-busy="true">
      <span className="vh" role="status">Loading</span>
      <i className="sk title-sk hero-sk" />
      <SkelChips />
      <SkelQuick />
      <i className="sk h2-sk" />
      <SkelCards n={6} snap />
    </div>
  );
}

/** Library page body. */
export function SkelLibraryPage() {
  return (
    <div aria-busy="true">
      <span className="vh" role="status">Loading your library</span>
      <i className="sk title-sk" />
      <i className="sk l2 bar-sk" />
      <SkelChips n={2} />
      <SkelCards n={8} />
    </div>
  );
}

/** Wrapped (stats) body. */
export function SkelStats() {
  return (
    <div className="wrapped" aria-busy="true">
      <span className="vh" role="status">Counting your plays</span>
      <div className="cells">{range(4).map((i) => <div className="cell" key={i}><i className="sk l3" style={w(46)} /><i className="sk l2" style={w(62)} /></div>)}</div>
      <div className="split">
        {range(2).map((c) => (
          <div key={c}>
            <i className="sk h3-sk" />
            {range(5).map((i) => <div className="rank skel-rank" key={i}><i className="sk l2" style={{ width: 22 }} /><div><i className="sk l1" style={w(70 - i * 6)} /></div><i className="sk l2" style={{ width: 28 }} /></div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Right-hand panel: disc, title, lyrics card. */
export function SkelDock({ lyrics = true }: { lyrics?: boolean }) {
  return (
    <div className="dock-b dock-sk" aria-busy="true">
      <span className="vh" role="status">Loading player</span>
      <i className="sk disc-sk" />
      <div className="meta"><div><i className="sk l3" style={{ width: '70%', height: 26, marginBottom: 10 }} /><i className="sk l2" style={w(40)} /></div></div>
      {lyrics && <div className="lcard"><div className="lc-h"><i className="sk l1" style={{ width: 70 }} /></div><div className="lyr-skel">{[72, 90, 58, 82, 66, 76].map((p, i) => <i className="sk" key={i} style={w(p)} />)}</div></div>}
    </div>
  );
}

/** Edit-details page. */
export function SkelForm() {
  return (
    <div className="edpage" aria-busy="true">
      <span className="vh" role="status">Loading</span>
      <i className="sk l3 edbar-sk" />
      <div className="edbody">
        <i className="sk drop-sk" />
        <i className="sk field-sk" />
        <i className="sk btn-sk" />
      </div>
    </div>
  );
}

/** Generic page: title + rows. Used by loading.tsx and Suspense fallbacks. */
export function SkelPage({ rows = 8, label = 'Loading' }: { rows?: number; label?: string }) {
  return (<><i className="sk title-sk" /><SkelRows n={rows} label={label} /></>);
}

/** Search drop-down placeholder rows. */
export function SkelDrop({ n = 4 }: { n?: number }) {
  return (
    <div aria-busy="true">
      <span className="vh" role="status">Searching</span>
      {range(n).map((i) => (
        <div className="sdrop-i skel" key={i}>
          <i className="sk sq48" />
          <div className="info"><i className="sk l1" style={w(70 - (i % 2) * 14)} /><i className="sk l2" style={w(38)} /></div>
          <span />
        </div>
      ))}
    </div>
  );
}

/** Login / sign-up form while the route loads. */
export function SkelAuth() {
  return (
    <div className="auth2-col" aria-busy="true">
      <span className="vh" role="status">Loading</span>
      <i className="sk seg-sk" />
      <div><i className="sk h1-sk" /><i className="sk l1" style={{ width: '70%', marginTop: 12 }} /></div>
      <div className="auth2-fields">
        {range(2).map((i) => <div className="field" key={i}><i className="sk l2" style={{ width: 90 }} /><i className="sk field-sk" /></div>)}
      </div>
      <i className="sk btn-sk tall" />
    </div>
  );
}

/** The player bar's left side (disc + two lines) while the saved queue is still loading. Render inside .pl */
export function SkelNowPlaying() {
  return (
    <>
      <span className="vh" role="status">Loading player</span>
      <i className="sk pl-disc-sk" />
      <div className="info"><i className="sk l1" style={w(80)} /><i className="sk l2" style={w(46)} /></div>
    </>
  );
}

/** The whole app frame, shown while we check who you are. Same grid as the real shell, so it just fills in. */
export default function ShellSkeleton() {
  return (
    <div className="app skel-app" aria-busy="true">
      <span className="vh" role="status">Loading Vibe Hai</span>
      <header className="gtop">
        <span className="glogo">
          <img src="/logo-wordmark.svg" alt="" className="gl-big" width={160} height={40} />
          <img src="/logo-mark.svg" alt="" className="gl-small" width={36} height={36} />
        </span>
        <div className="gmid">
          <i className="sk homebtn-sk" />
          <i className="sk sbox-sk" />
        </div>
        <i className="sk av-sk" />
      </header>

      <aside className="rail panel" aria-hidden="true">
        <div className="lib-h"><i className="sk l1" style={{ width: 110, height: 16 }} /><i className="sk sq24" /></div>
        <div className="lib-chips"><i className="sk chip-sk" style={{ width: 78 }} /><i className="sk chip-sk" style={{ width: 62 }} /></div>
        <SkelLib n={6} />
      </aside>

      <main className="stage panel" aria-hidden="true"><div className="view"><SkelHome /></div></main>

      <aside className="dock" aria-hidden="true"><div className="dock-h"><i className="sk l1" style={{ width: 90, height: 16 }} /></div><SkelDock /></aside>

      <footer className="pbar" aria-hidden="true">
        <div className="pl pl-sk"><SkelNowPlaying /></div>
        <div className="pc"><div className="ctl">{range(5).map((i) => <i className={'sk ctl-sk' + (i === 2 ? ' main' : '')} key={i} />)}</div><i className="sk seek-sk" /></div>
        <div className="pr"><i className="sk sq24" /><i className="sk sq24" /><i className="sk sq24" /><i className="sk vol-sk" /></div>
      </footer>

      <nav className="tabbar" aria-hidden="true">{range(5).map((i) => <span className="skel-tab" key={i}><i className="sk sq24" /><i className="sk l2" style={{ width: 28 }} /></span>)}</nav>
    </div>
  );
}

/** Bell drop-down: same rows as the real activity list (round icon, two text lines, time), so nothing jumps when it loads. */
export function SkelActivity({ n = 5 }: { n?: number }) {
  return (
    <ul className="act act-skel" aria-busy="true">
      <li className="vh" role="status">Loading activity</li>
      {range(n).map((i) => (
        <li key={i} style={vi(i)}>
          <div>
            <i className="sk ai-sk" />
            <span className="at-sk"><i className="sk l1" style={w(88 - (i % 3) * 14)} /><i className="sk l2" style={w(46 + (i % 2) * 12)} /></span>
            <i className="sk t-sk" />
          </div>
        </li>
      ))}
    </ul>
  );
}
