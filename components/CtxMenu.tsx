'use client';
import { useLayoutEffect, useEffect, useRef, useState } from 'react';

/* Right-click menu: opens at the mouse, stays inside the window, closes on click outside / Esc / scroll / resize. */
export default function CtxMenu({ x, y, onClose, children }: { x: number; y: number; onClose: () => void; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y, ready: false });
  useLayoutEffect(() => {
    const r = el.current?.getBoundingClientRect(); if (!r) return;
    const m = 8;
    setPos({ x: Math.max(m, Math.min(x, window.innerWidth - r.width - m)), y: Math.max(m, Math.min(y, window.innerHeight - r.height - m)), ready: true });
  }, [x, y]);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (el.current && !el.current.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const away = () => onClose();
    document.addEventListener('mousedown', down, true); window.addEventListener('keydown', key);
    window.addEventListener('resize', away); window.addEventListener('blur', away); window.addEventListener('scroll', away, true);
    return () => { document.removeEventListener('mousedown', down, true); window.removeEventListener('keydown', key); window.removeEventListener('resize', away); window.removeEventListener('blur', away); window.removeEventListener('scroll', away, true); };
  }, [onClose]);
  return (
    <div ref={el} className="ctxm" role="menu" style={{ left: pos.x, top: pos.y, visibility: pos.ready ? 'visible' : 'hidden' }} onContextMenu={(e) => e.preventDefault()}>
      {children}
    </div>
  );
}
