'use client';
import Link from 'next/link';
import { useRef } from 'react';
import Icon from './Icon';
import Logo from './Logo';
import { useApp } from './AppProvider';
import { ago, fmt, type T } from '@/lib/types';

export const CATS = ['Classic', '90s', 'New', 'Instrumental', 'Lo-fi', 'Bollywood', 'Acoustic', 'Hip hop'];
export const coverOf = (p: any) => p.cover || p.first_thumb || null;
export const countOf = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

export function Empty({ title, body, href, action }: { title: string; body: string; href?: string; action?: string }) {
  return (
    <div className="empty">
      <Logo kind="mark" />
      <div>
        <h3>{title}</h3><p>{body}</p>
        {href && action && <Link className="btn solid sm" href={href}>{action}</Link>}
      </div>
    </div>
  );
}

export function SkelRows({ n = 8, label = 'Loading' }: { n?: number; label?: string }) {
  return (
    <div className="skel-list" aria-busy="true">
      <span className="vh" role="status">{label}</span>
      {Array.from({ length: n }, (_, i) => <div className="skel-row" key={i}><i className="sk sq" /><div><i className="sk l1" /><i className="sk l2" /></div></div>)}
    </div>
  );
}

export function SkelHero() {
  return <div className="hero skel-hero" aria-hidden="true"><i className="sk cvbox" /><div className="hero-t"><i className="sk l2" /><i className="sk l3" /></div></div>;
}

export function THead({ dated = false }: { dated?: boolean }) {
  return (
    <div className={'thead' + (dated ? ' dated' : '')}><span>#</span><span>Title</span>{dated && <span>Date added</span>}<span /><span className="dcol"><Icon n="clock" size={16} /></span><span /></div>
  );
}

/** One song row. `onPlay` decides what a click does (search / liked / playlist). */
export function Row({ t, i, ctx, onPlay, dated = false }: { t: T; i: number; ctx: 'search' | 'queue' | 'liked' | 'list'; onPlay: () => void; dated?: boolean }) {
  const { track, playing, liked, like, setMenu } = useApp();
  const isCur = track?.id === t.id;
  const lk = liked(t.id);
  const timer = useRef<any>(null), long = useRef(false);
  const down = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    long.current = false; clearTimeout(timer.current);
    timer.current = setTimeout(() => { long.current = true; setMenu({ t, i, ctx }); }, 500);
  };
  const cancel = () => clearTimeout(timer.current);
  const play = () => { if (long.current) { long.current = false; return; } onPlay(); };
  return (
    <div className={'row' + (dated ? ' dated' : '') + (isCur ? ' cur on' : '')} style={{ ['--i' as any]: Math.min(i, 14) }}
      onPointerDown={down} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onContextMenu={(e) => { if ((e.nativeEvent as any).pointerType === 'touch') e.preventDefault(); }}>
      <button className="num" onClick={play} aria-label={`Play ${t.title} by ${t.artist}`}>
        {isCur ? <span className={'eq' + (playing ? '' : ' off')} aria-hidden="true"><i /><i /><i /></span> : <><span className="n">{i + 1}</span><span className="hov"><Icon n="play" solid size={16} /></span></>}
      </button>
      <div className="tt" onClick={play}>
        <img src={t.thumb} alt="" loading="lazy" decoding="async" width={44} height={44} />
        <div className="info"><b>{t.title}</b><span>{t.artist}{t.duration ? <em className="pd"> &middot; {fmt(t.duration)}</em> : null}</span></div>
      </div>
      {dated && <span className="added">{ago(t.added)}</span>}
      <button className={'ib lk' + (lk ? ' on' : '')} onClick={() => like(t)} aria-label={lk ? 'Remove from Liked Songs' : 'Add to Liked Songs'} aria-pressed={lk}><Icon n={lk ? 'check' : 'plus'} size={18} /></button>
      <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
      <button className="ib mo" onClick={() => setMenu({ t, i, ctx })} aria-label="Song options"><Icon n="more" size={18} /></button>
    </div>
  );
}

export function Cover({ p, size = 20, big = false }: { p: any; size?: number; big?: boolean }) {
  const c = coverOf(p);
  return <span className={'cv' + (big ? ' big' : '')} style={c ? { backgroundImage: `url("${c}")` } : undefined}>{!c && <Icon n="note" size={size} />}</span>;
}

export function OwnerRow({ extra }: { extra: React.ReactNode }) {
  const { user } = useApp();
  const shown = user.display_name || user.username;
  return (
    <p className="own"><span className={'av sm' + (user.avatar ? ' img' : '')} style={user.avatar ? { backgroundImage: `url("${user.avatar}")` } : undefined}>{!user.avatar && (shown || '?')[0].toUpperCase()}</span><b>{shown}</b> &middot; {extra}</p>
  );
}
