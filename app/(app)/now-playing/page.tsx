'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import CdPlayer from '@/components/CdPlayer';
import { Controls, Seek } from '@/components/Player';
import { useApp } from '@/components/AppProvider';

export default function NowPlayingPage() {
  const router = useRouter();
  const {
    track, playing, cur, dur, shuffle, setShuffle, repeat, setRepeat,
    liked, like, toggle, prev, next, seekTo, setMenu, ctxName, idx,
  } = useApp();

  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);
  const reducedMotion = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      reducedMotion.current = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    }
  }, []);

  useEffect(() => {
    if (!track) {
      router.replace('/');
      return;
    }
    document.title = `${track.title} · Vibe Hai`;
  }, [track, router]);

  if (!track) return null;

  const isLiked = liked(track.id);

  const onTouchStart = (e: React.TouchEvent) => {
    startY.current = e.touches[0].clientY;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null || reducedMotion.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy > 0) setDragY(Math.min(dy, 220));
  };
  const onTouchEnd = () => {
    if (startY.current === null) return;
    if (dragY > 80) {
      setDragY(0);
      startY.current = null;
      router.back();
      return;
    }
    setDragY(0);
    startY.current = null;
  };

  return (
    <div
      className="sheet-page"
      role="dialog"
      aria-modal="true"
      aria-label="Now playing"
      style={dragY ? { transform: `translateY(${dragY}px)` } : undefined}
    >
      <div className="sheet-in">
        <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <div className="sheet-grab" aria-hidden="true" />
          <div className="sheet-top">
            <button className="ib" onClick={() => router.back()} aria-label="Close player">
              <Icon n="down" size={24} />
            </button>
            <span>{ctxName || 'Now playing'}</span>
            <button className="ib" onClick={() => setMenu({ t: track, i: idx, ctx: 'search' })} aria-label="Song options">
              <Icon n="more" size={22} />
            </button>
          </div>
        </div>

        <div className="cover-wrap">
          <CdPlayer track={track} playing={playing} buttons={false} />
        </div>

        <div className="sheet-right">
          <div className="meta">
            <div>
              <h2>{track.title}</h2>
              <p>{track.artist}</p>
            </div>
            <button
              className={'ib heart' + (isLiked ? ' on' : '')}
              onClick={() => like(track)}
              aria-label={isLiked ? 'Remove from Liked' : 'Add to Liked'}
              aria-pressed={isLiked}
            >
              <Icon n={isLiked ? 'check' : 'plus'} size={22} />
            </button>
          </div>

          <Seek
            cur={cur}
            dur={dur}
            onSeek={(f: number) => dur && seekTo(f * dur)}
            onSeekBy={(s: number) => seekTo(Math.max(0, Math.min(dur, cur + s)))}
            under
          />

          <Controls
            playing={playing}
            shuffle={shuffle}
            repeat={repeat}
            onToggle={toggle}
            onPrev={prev}
            onNext={() => next()}
            onShuffle={() => setShuffle(!shuffle)}
            onRepeat={() => setRepeat(!repeat)}
          />
        </div>

        <div className="sheet-foot">
          <Link href="/lyrics">
            <Icon n="mic" size={18} />
            Lyrics
          </Link>
          <Link href="/queue">
            <Icon n="queue" size={18} />
            Queue
          </Link>
        </div>
      </div>
    </div>
  );
}
