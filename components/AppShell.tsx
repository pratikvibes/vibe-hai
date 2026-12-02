'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Icon from './Icon';
import Logo from './Logo';
import Player from './Player';
import { NowPanel, QueuePanel, LyricsPanel } from './Panels';
import { Dialog, Editor } from './Views';
import { useApp, NAV, TABBAR, coverOf } from './AppProvider';
import { api, total, totalSecs, MAX_LIST, type T } from '@/lib/types';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    user, tab, go_tab, q, typeIn, submit, pickItem, onSearchKey, gmid, searchEl, stage,
    sBusy, focus, setFocus, hi, setHi, recents, saveRecents, sameR, dropItems,
    queue, idx, track, playing, cur, dur, shuffle, setShuffle, repeat, setRepeat,
    vol, setVol, mute, panel, setPanel, mob, ctxName, autoBusy,
    likes, liked, like, lists, loadLists, open, setOpen, openList, addToList,
    lyr, offset, setOffset, go, addQ, addNext, move, removeQ, clearQ, next, prev,
    toggle, seekTo, onPanel, openNow, full, logout, say, toast,
    pick, setPick, edit, setEdit, del, setDel, lm, setLm, menu, setMenu, more, setMore, offline,
  } = useApp();

  const [libQ, setLibQ] = useState('');
  const [libS, setLibS] = useState(false);
  const [libF, setLibF] = useState<'' | 'lists' | 'liked'>('');
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const shown = user.display_name || user.username;
  const initial = (shown || '?')[0].toUpperCase();
  const avImg = user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined;
  const avCls = user.avatar ? ' img' : '';
  const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;
  const moreActive = !TABBAR.includes(tab);
  const libLists = lists.filter((p) => !libQ.trim() || p.name.toLowerCase().includes(libQ.trim().toLowerCase()));
  const showLiked = libF !== 'lists' && (!libQ.trim() || 'liked songs'.includes(libQ.trim().toLowerCase()));
  const dockOn = !mob && !!panel;
  const userQueuedCount = queue.filter((t, i) => i > idx && !t.auto).length;
  const nextUp = queue.map((t, i) => ({ t, i })).filter((x) => x.i > idx).slice(0, 2);

  const onMiniTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    swipeStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const onMiniTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStart.current) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - swipeStart.current.x;
    const dy = touch.clientY - swipeStart.current.y;
    swipeStart.current = null;
    if (dy < -50 && Math.abs(dy) > Math.abs(dx)) openNow();
    else if (dx < -60 && Math.abs(dx) > Math.abs(dy)) next();
    else if (dx > 60 && Math.abs(dx) > Math.abs(dy)) prev();
  };

  return (
    <div className={'app' + (dockOn ? '' : ' nodock') + (track ? ' has-track' : '')}>
      <a href="#main-content" className="skip">Skip to content</a>

      {offline && (
        <div className="offline" role="status">
          <Icon n="warn" size={14} />
          You&apos;re offline. Playing from memory; search and sync are paused.
        </div>
      )}

      {/* top bar */}
      <header className="gtop">
        <Link className="glogo" href="/" aria-label="Vibe Hai home"><Logo kind="word" /></Link>
        <div className="gmid" ref={gmid}>
          <Link className={'homebtn' + (tab === 'Home' ? ' on' : '')} href="/" aria-label="Home" aria-current={tab === 'Home' ? 'page' : undefined}>
            <Icon n="home" size={22} solid={tab === 'Home'} />
          </Link>
          <form className={'sbox' + (sBusy ? ' loading' : '')} onSubmit={(e) => { e.preventDefault(); submit(); }} role="search">
            <Icon n="search" size={20} />
            <input
              ref={searchEl}
              placeholder="What do you want to play?"
              value={q}
              onChange={(e) => typeIn(e.target.value)}
              onFocus={() => setFocus(true)}
              onKeyDown={onSearchKey}
              aria-label="Search"
              aria-expanded={focus && dropItems.length > 0}
              aria-controls="sdrop"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
            />
            {q && <button type="button" className="ib bare" onClick={() => { typeIn(''); searchEl.current?.focus(); }} aria-label="Clear search"><Icon n="x" size={18} /></button>}
          </form>
          {focus && (dropItems.length > 0 || sBusy || mob) && (
            <div className="sdrop" id="sdrop" role="listbox" aria-label={q.trim() ? 'Suggestions' : 'Recent searches'}>
              <div className="sdrop-head">
                <button type="button" className="ib" onClick={() => { setFocus(false); searchEl.current?.blur(); }} aria-label="Close search"><Icon n="back" size={22} /></button>
                <form className={'sbox' + (sBusy ? ' loading' : '')} onSubmit={(e) => { e.preventDefault(); submit(); }} role="search">
                  <Icon n="search" size={18} />
                  <input
                    autoFocus={mob}
                    placeholder="What do you want to play?"
                    value={q}
                    onChange={(e) => typeIn(e.target.value)}
                    onKeyDown={onSearchKey}
                    aria-label="Search"
                    enterKeyHint="search"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {q && <button type="button" className="ib bare" onClick={() => typeIn('')} aria-label="Clear search"><Icon n="x" size={16} /></button>}
                </form>
              </div>
              {!q.trim() && recents.length > 0 && <h4>Recent searches</h4>}
              {dropItems.map((it, n) => (
                <div
                  key={it.k === 't' ? 't' + it.t.id : 'q' + it.q}
                  className={'sdrop-i' + (hi === n ? ' hi' : '')}
                  role="option"
                  aria-selected={hi === n}
                  onMouseEnter={() => setHi(n)}
                  onClick={() => pickItem(it)}
                >
                  {it.k === 't' ? <img src={it.t.thumb} alt="" width={48} height={48} loading="lazy" /> : <span className="sq"><Icon n="search" size={20} /></span>}
                  <div className="info">
                    {it.k === 't'
                      ? <><b>{it.t.title}</b><span>Song &middot; {it.t.artist}</span></>
                      : <><b>{q.trim() ? <>Search for &ldquo;{it.q}&rdquo;</> : it.q}</b><span>{q.trim() ? 'Press Enter to see all results' : 'Search'}</span></>}
                  </div>
                  {!q.trim()
                    ? <button type="button" className="ib rm" onClick={(e) => { e.stopPropagation(); saveRecents(recents.filter((x) => !sameR(x, it))); }} aria-label="Remove from recent searches"><Icon n="x" size={16} /></button>
                    : <span />}
                </div>
              ))}
              {q.trim() && sBusy && <p className="mute small sdrop-note">Searching...</p>}
              {!q.trim() && recents.length > 0 && <button type="button" className="sdrop-clear" onClick={() => saveRecents([])}>Clear recent searches</button>}
            </div>
          )}
        </div>
        {mob ? (
          <Link className={'av' + avCls} style={avImg} href="/more" aria-label="Account and more">{!user.avatar && initial}</Link>
        ) : (
          <button className={'av' + avCls} style={avImg} onClick={() => setMore(true)} aria-label="Account and more">{!user.avatar && initial}</button>
        )}
      </header>

      {/* library rail (desktop) */}
      <aside className="rail panel" aria-label="Your Library">
        <div className="lib-h">
          <Link className={'lib-t' + (pathname === '/library' ? ' on' : '')} href="/library" aria-current={pathname === '/library' ? 'page' : undefined}>
            <Icon n="library" size={24} />Your Library
          </Link>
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
            <Link className={'lib-i' + (pathname === '/liked' ? ' on' : '')} href="/liked" title="Liked Songs" aria-current={pathname === '/liked' ? 'page' : undefined}>
              <span className="cv liked"><Icon n="heart" solid size={20} /></span>
              <div><b>Liked Songs</b><span>Playlist &middot; {countOf(likes.length)}{likes.length ? ` \u00b7 ${total(likes)}` : ''}</span></div>
              {playing && ctxName === 'Liked Songs' && <span className="eq" aria-hidden="true"><i /><i /><i /></span>}
            </Link>
          )}
          {libF !== 'liked' && libLists.map((p) => {
            const active = pathname === `/playlist/${p.id}`;
            return (
              <Link key={p.id} prefetch={false} className={'lib-i' + (active ? ' on' : '')} href={`/playlist/${p.id}`} title={p.name} aria-current={active ? 'page' : undefined}>
                <span className="cv" style={coverOf(p) ? { backgroundImage: `url("${coverOf(p)}")` } : undefined}>{!coverOf(p) && <Icon n="note" size={20} />}</span>
                <div><b>{p.name}</b><span>Playlist &middot; {countOf(p.count)}{p.secs ? ` \u00b7 ${totalSecs(p.secs)}` : ''}</span></div>
                {playing && ctxName === p.name && <span className="eq" aria-hidden="true"><i /><i /><i /></span>}
              </Link>
            );
          })}
        </div>
      </aside>

      {/* main stage */}
      <main id="main-content" className="stage panel" ref={stage}>
        <div className="stage-in">
          <div className="view" key={pathname}>
            {children}
          </div>
        </div>
      </main>

      {/* right side dock (desktop) */}
      {dockOn && (
        <aside className="dock" aria-label={panel === 'queue' ? 'Queue' : panel === 'lyrics' ? 'Lyrics' : 'Now playing'}>
          {panel === 'now' && (
            <NowPanel
              track={track} ctx={ctxName} liked={track ? liked(track.id) : false} lyr={lyr} cur={cur} dur={dur} no={idx + 1}
              playing={playing} offset={offset} onSeek={seekTo} onSeekBy={(s: number) => seekTo(Math.max(0, Math.min(dur, cur + s)))}
              onToggle={toggle} onPrev={prev} onNext={() => next()}
              onLike={() => track && like(track)} onMore={() => track && setMenu({ t: track, i: idx, ctx: 'search' })}
              onLyrics={() => setPanel('lyrics')} onQueue={() => setPanel('queue')} onGo={go} nextUp={nextUp} onClose={() => setPanel(null)}
            />
          )}
          {panel === 'lyrics' && <LyricsPanel track={track} lyr={lyr} cur={cur} offset={offset} setOffset={setOffset} onSeek={seekTo} onClose={() => setPanel(null)} />}
          {panel === 'queue' && <QueuePanel queue={queue} idx={idx} playing={playing} loading={autoBusy} ctxName={ctxName} onGo={go} onMove={move} onRemove={removeQ} onClear={clearQ} onMore={(t: T, i: number) => setMenu({ t, i, ctx: 'queue' })} onClose={() => setPanel(null)} />}
        </aside>
      )}

      {/* desktop bottom player bar */}
      <Player
        track={track} no={idx + 1} playing={playing} cur={cur} dur={dur} shuffle={shuffle} repeat={repeat}
        liked={track ? liked(track.id) : false} vol={vol} panel={panel}
        onToggle={toggle} onPrev={prev} onNext={() => next()}
        onShuffle={() => setShuffle(!shuffle)} onRepeat={() => setRepeat(!repeat)} onLike={() => track && like(track)}
        onSeek={(f: number) => dur && seekTo(f * dur)} onSeekBy={(s: number) => seekTo(Math.max(0, Math.min(dur, cur + s)))}
        onVol={setVol} onMute={mute} onPanel={onPanel} onOpenNow={openNow} onFull={full}
      />

      {/* phone mini player + tab bar */}
      {mob && track && pathname !== '/now-playing' && (
        <div
          className={'mini' + (playing ? ' on' : '')}
          onClick={openNow}
          onTouchStart={onMiniTouchStart}
          onTouchEnd={onMiniTouchEnd}
          role="button"
          tabIndex={0}
          aria-label="Open player"
          onKeyDown={(e) => { if (e.key === 'Enter') openNow(); }}
        >
          <i className="mini-p" style={{ width: (dur ? (cur / dur) * 100 : 0) + '%' }} />
          <span className="mini-art"><img className="mini-disc" src={track.thumb} alt="" width={44} height={44} /><i className="mini-hub" /></span>
          <div className="info"><b>{track.title}</b><span>{track.artist}</span></div>
          <button className={'mini-btn mini-like' + (liked(track.id) ? ' on' : '')} onClick={(e) => { e.stopPropagation(); like(track); }} aria-label={liked(track.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}>
            <Icon n={liked(track.id) ? 'check' : 'plus'} size={22} />
          </button>
          <button className="mini-btn" onClick={(e) => { e.stopPropagation(); toggle(); }} aria-label={playing ? 'Pause' : 'Play'}>
            <Icon n={playing ? 'pause' : 'play'} solid size={24} />
          </button>
        </div>
      )}

      {pathname !== '/now-playing' && (
        <nav className="tabbar" aria-label="Main">
          {TABBAR.map((k) => {
            const n = NAV.find((x) => x.k === k)!;
            const active = tab === k;
            return (
              <Link key={k} href={n.href} className={active ? 'on' : ''} aria-current={active ? 'page' : undefined}>
                <Icon n={n.icon} size={24} solid={active && (k === 'Home' || k === 'Liked')} />
                {k === 'Queue' && userQueuedCount > 0 && <span className="tab-badge">{userQueuedCount > 99 ? '99+' : userQueuedCount}</span>}
                <span>{n.label}</span>
              </Link>
            );
          })}
          <Link href="/more" className={moreActive ? 'on' : ''} aria-current={moreActive ? 'page' : undefined}>
            <Icon n="more" size={24} />
            <span>More</span>
          </Link>
        </nav>
      )}

      <div id="yt" />

      {/* global dialogs */}
      {menu && (
        <Dialog onClose={() => setMenu(null)} title="Song options">
          <div className="dlg-song"><img src={menu.t.thumb} alt="" width={48} height={48} /><div><b>{menu.t.title}</b><span>{menu.t.artist}</span></div></div>
          <div className="dlg-list">
            <button onClick={() => { addNext(menu.t); setMenu(null); }}><Icon n="next" size={18} />Play next</button>
            <button onClick={() => { addQ(menu.t); setMenu(null); }}><Icon n="queue" size={18} />Add to queue</button>
            <span className="dlg-sep" />
            <button onClick={() => { setPick(menu.t); setMenu(null); }}><Icon n="plus" size={18} />Add to playlist</button>
            <button onClick={() => { like(menu.t); setMenu(null); }}><Icon n={liked(menu.t.id) ? 'check' : 'heart'} size={18} />{liked(menu.t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</button>
            {menu.ctx === 'queue' && <>
              <span className="dlg-sep" />
              {menu.i > 0 && <button onClick={() => { move(menu.i, menu.i - 1); setMenu(null); }}><Icon n="up" size={18} />Move up</button>}
              {menu.i < queue.length - 1 && <button onClick={() => { move(menu.i, menu.i + 1); setMenu(null); }}><Icon n="down" size={18} />Move down</button>}
              <button className="danger" onClick={() => { removeQ(menu.i); setMenu(null); }}><Icon n="trash" size={18} />Remove from queue</button>
            </>}
            {menu.ctx === 'list' && open && <>
              <span className="dlg-sep" />
              <button className="danger" onClick={async () => { await api(`/api/playlists/${open.id}/tracks?row=${menu.t.row}`, 'DELETE'); setMenu(null); openList(open.id); loadLists(); }}>
                <Icon n="trash" size={18} />Remove from this playlist
              </button>
            </>}
          </div>
        </Dialog>
      )}
      {pick && (
        <Dialog onClose={() => setPick(null)} title="Add to playlist">
          <h3 className="dlg-title">Add to playlist</h3>
          <div className="dlg-list">
            {lists.map((p) => (
              <button key={p.id} disabled={p.count >= MAX_LIST} onClick={() => addToList(p.id)}>
                <Icon n="note" size={18} />{p.name}<small>{p.count >= MAX_LIST ? 'Full' : `${p.count}/${MAX_LIST}`}</small>
              </button>
            ))}
          </div>
          {!lists.length && <p className="mute">You have no playlists yet.</p>}
          <div className="dlg-actions">
            <button className="btn" onClick={() => setPick(null)}>Cancel</button>
            <button className="btn solid" onClick={() => { setPick(null); if (mob) router.push('/playlist/new'); else setEdit({ name: '', cover: null }); }}>New playlist</button>
          </div>
        </Dialog>
      )}
      {lm && open && (
        <Dialog onClose={() => setLm(false)} title="Playlist options">
          <div className="dlg-list">
            <button onClick={() => { setLm(false); if (mob) router.push(`/playlist/${open.id}/edit`); else setEdit({ id: open.id, name: open.name, cover: open.cover }); }}><Icon n="edit" size={18} />Edit details</button>
            <button className="danger" onClick={() => { setLm(false); setDel(open); }}><Icon n="trash" size={18} />Delete playlist</button>
          </div>
        </Dialog>
      )}
      {del && (
        <Dialog onClose={() => setDel(null)} title="Delete playlist">
          <h3 className="dlg-title">Delete {del.name}?</h3>
          <p className="mute">The playlist and its cover are removed. Your liked songs stay as they are.</p>
          <div className="dlg-actions">
            <button className="btn" onClick={() => setDel(null)} autoFocus>Cancel</button>
            <button className="btn danger solid" onClick={async () => { await api('/api/playlists/' + del.id, 'DELETE'); setDel(null); setOpen(null); loadLists(); say('Playlist deleted'); router.push('/library'); }}>Delete playlist</button>
          </div>
        </Dialog>
      )}
      {more && (
        <Dialog onClose={() => setMore(false)} title="More">
          <div className="dlg-user"><span className={'av' + avCls} style={avImg}>{!user.avatar && initial}</span><div><b>{shown}</b><div className="small mute">{user.email}</div></div></div>
          <div className="dlg-list">
            {NAV.filter((n) => !TABBAR.includes(n.k) && (mob || n.k !== 'Lyrics')).map((n) => (
              <button key={n.k} onClick={() => go_tab(n.k)}><Icon n={n.icon} size={18} />{n.label}</button>
            ))}
            <button onClick={() => { setMore(false); router.push('/shortcuts'); }}><Icon n="keyboard" size={18} />Keyboard shortcuts</button>
            <span className="dlg-sep" />
            <button className="danger" onClick={logout}><Icon n="logout" size={18} />Log out</button>
          </div>
        </Dialog>
      )}
      {edit && (
        <Editor
          init={edit}
          close={() => setEdit(null)}
          saved={(newId?: number) => {
            setEdit(null);
            loadLists();
            if (open) openList(open.id);
            else if (newId && !edit.id) router.push('/playlist/' + newId);
          }}
        />
      )}
      {toast && <div className="toast" role="status" key={toast}>{toast}</div>}
    </div>
  );
}
