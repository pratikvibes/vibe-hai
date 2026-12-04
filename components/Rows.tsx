'use client';
import Link from 'next/link';
import { useRef } from 'react';
import Icon from './Icon';
import Logo from './Logo';
import { DlIconBtn } from './DownloadCenter';
import { useApp } from './AppProvider';
import { ago, fmt, type T } from '@/lib/types';
import type { Sortable } from './useSortable';
import { coverStyle, coverUrl, coverInitial } from '@/lib/cover';

export const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'];
export { coverUrl as coverOf } from '@/lib/cover';
export const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

export function Empty({ title, body, href, action, onAction }: { title: string; body: string; href?: string; action?: string; onAction?: () => void }) {
  return (
    <div className="empty">
      <Logo kind="mark" />
      <div>
        <h3>{title}</h3><p>{body}</p>
        {href && action && <Link className="btn solid sm" href={href}>{action}</Link>}
        {onAction && action && <button className="btn solid sm" onClick={onAction}>{action}</button>}
      </div>
    </div>
  );
}

export { SkelRows, SkelHero } from './Skeletons';

export function THead({ dated = false }: { dated?: boolean }) {
  return (
    <div className={'thead' + (dated ? ' dated' : '')}><span>#</span><span>Title</span>{dated && <span>Date added</span>}<span /><span /><span className="dcol"><Icon n="clock" size={16} /></span><span /></div>
  );
}

/** One song row. `onPlay` decides what a click does (search / liked / playlist). */
export function Row({ t, i, ctx, onPlay, dated = false, sort }: { t: T; i: number; ctx: 'search' | 'queue' | 'liked' | 'list'; onPlay: () => void; dated?: boolean; sort?: Sortable }) {
  const { track, playing, liked, like, setMenu, openMenu, openDownload, dlState } = useApp();
  const isCur = track?.id === t.id;
  const lk = liked(t.id);
  const timer = useRef<any>(null), long = useRef(false);
  const down = (e: React.PointerEvent) => {
    if (sort) return sort.down(e, i, () => setMenu({ t, i, ctx })); // drag to reorder (hold first on touch); a plain hold-and-release still opens the menu
    if (e.pointerType !== 'touch') return;
    long.current = false; clearTimeout(timer.current);
    timer.current = setTimeout(() => { long.current = true; setMenu({ t, i, ctx }); }, 500);
  };
  const cancel = () => clearTimeout(timer.current);
  const play = () => { if (long.current) { long.current = false; return; } onPlay(); };
  return (
    <div className={'row' + (dated ? ' dated' : '') + (isCur ? ' cur on' : '')} style={{ ['--i' as any]: Math.min(i, 14) }}
      data-srow={sort ? i : undefined} onDragStart={sort ? (e) => e.preventDefault() : undefined}
      onPointerDown={down} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onContextMenu={(e) => { if ((e.nativeEvent as any).pointerType === 'touch') e.preventDefault(); else openMenu(t, i, ctx, e); }}>
      <button className="num" onClick={play} aria-label={`Play ${t.title} by ${t.artist}`}>
        {isCur ? <span className={'eq' + (playing ? '' : ' off')} aria-hidden="true"><i /><i /><i /></span> : <><span className="n">{i + 1}</span><span className="hov"><Icon n="play" solid size={16} /></span></>}
      </button>
      <div className="tt" onClick={play}>
        <img src={t.thumb} alt="" loading="lazy" decoding="async" width={44} height={44} draggable={false} />
        <div className="info"><b>{t.title}</b><span>{t.artist}{t.duration ? <em className="pd"> &middot; {fmt(t.duration)}</em> : null}</span></div>
      </div>
      {dated && <span className="added">{ago(t.added)}</span>}
      <button className={'ib lk' + (lk ? ' on' : '')} onClick={() => like(t)} aria-label={lk ? 'Remove from Liked Songs' : 'Add to Liked Songs'} aria-pressed={lk}><Icon n={lk ? 'check' : 'plus'} size={18} /></button>
      <DlIconBtn track={t} state={dlState ? dlState(t.id) : null} onClick={(e) => { e.stopPropagation(); openDownload(t); }} size={17} className="ib dlbtn rowdl" />
      <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
      <button className="ib mo" onClick={() => setMenu({ t, i, ctx })} aria-label="Song options"><Icon n="more" size={18} /></button>
    </div>
  );
}

export function Cover({ p, size = 20, big = false }: { p: any; size?: number; big?: boolean }) {
  const has = !!coverUrl(p);
  return <span className={'cv' + (big ? ' big' : '') + (has ? '' : ' gen')} style={coverStyle(p)}>{!has && <i className="ini">{coverInitial(p)}</i>}</span>;
}

export function OwnerRow({ extra, owner }: { extra: React.ReactNode; owner?: any }) {
  const { user } = useApp();
  const o = owner || user;
  const shown = o.display_name || o.username;
  return (
    <p className="own"><span className={'av sm' + (o.avatar ? ' img' : '')} style={o.avatar ? { backgroundImage: `url("${o.avatar}")` } : undefined}>{!o.avatar && (shown || '?')[0].toUpperCase()}</span><Link className="own-n" href={'/u/' + encodeURIComponent(o.username)}><b>{shown}</b></Link> &middot; {extra}</p>
  );
}
