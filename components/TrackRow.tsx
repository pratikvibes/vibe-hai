'use client';
import { useRef } from 'react';
import Link from 'next/link';
import Icon from './Icon';
import Logo from './Logo';
import { useApp, type Ctx } from './AppProvider';
import { T, fmt, ago } from '@/lib/types';

export function Empty({
  title,
  body,
  cta,
}: {
  title: string;
  body: string;
  cta?: { label: string; href?: string; onClick?: () => void };
}) {
  return (
    <div className="empty">
      <Logo kind="mark" />
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
        {cta && (
          <div className="empty-cta">
            {cta.href ? (
              <Link className="btn solid sm" href={cta.href}>
                {cta.label}
              </Link>
            ) : (
              <button className="btn solid sm" onClick={cta.onClick}>
                {cta.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function RowsSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="skel-list" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="skel-row" key={i}>
          <div className="skel skel-sq" />
          <div className="skel-lines">
            <div className="skel skel-l1" />
            <div className="skel skel-l2" />
          </div>
          <div className="skel skel-dur" />
        </div>
      ))}
    </div>
  );
}

export function TrackHead({ dated = false }: { dated?: boolean }) {
  return (
    <div className={'thead' + (dated ? ' dated' : '')}>
      <span>#</span>
      <span>Title</span>
      {dated && <span>Date added</span>}
      <span />
      <span className="dcol"><Icon n="clock" size={16} /></span>
      <span />
    </div>
  );
}

export function TrackRow({
  t,
  i,
  ctx,
  dated = false,
  onPlay,
}: {
  t: T;
  i: number;
  ctx: Ctx;
  dated?: boolean;
  onPlay: () => void;
}) {
  const { track, playing, liked, like, setMenu } = useApp();
  const isCur = track?.id === t.id;
  const pressTimer = useRef<any>(null);

  const startHold = () => {
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => setMenu({ t, i, ctx }), 500);
  };
  const endHold = () => clearTimeout(pressTimer.current);

  return (
    <div
      className={'row' + (dated ? ' dated' : '') + (isCur ? ' cur on' : '')}
      style={{ ['--i' as any]: Math.min(i, 8) }}
      onTouchStart={startHold}
      onTouchEnd={endHold}
      onTouchMove={endHold}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ t, i, ctx });
      }}
    >
      <button className="num" onClick={onPlay} aria-label={`Play ${t.title} by ${t.artist}`}>
        {isCur && playing ? (
          <span className="eq" aria-hidden="true"><i /><i /><i /></span>
        ) : (
          <>
            <span className="n">{i + 1}</span>
            <span className="hov"><Icon n="play" solid size={16} /></span>
          </>
        )}
      </button>
      <button className="tt" onClick={onPlay} aria-label={`Play ${t.title} by ${t.artist}`}>
        <img src={t.thumb} alt="" width={44} height={44} loading="lazy" decoding="async" />
        <div className="info">
          <b>{t.title}</b>
          <span>
            {t.artist}
            {t.duration ? ` · ${fmt(t.duration)}` : ''}
          </span>
        </div>
      </button>
      {dated && <span className="added">{ago(t.added)}</span>}
      <button
        className={'ib lk' + (liked(t.id) ? ' on' : '')}
        onClick={() => like(t)}
        aria-label={liked(t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
        aria-pressed={liked(t.id)}
      >
        <Icon n={liked(t.id) ? 'check' : 'plus'} size={18} />
      </button>
      <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
      <button className="ib mo" onClick={() => setMenu({ t, i, ctx })} aria-label="Song options">
        <Icon n="more" size={18} />
      </button>
    </div>
  );
}
