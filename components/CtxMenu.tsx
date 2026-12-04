'use client';
import { useLayoutEffect, useEffect, useRef, useState } from 'react';

/* Right-click menu: opens at the mouse, stays inside the window, closes on click outside / Esc / scroll / resize. */
export default function CtxMenu({ x, y, onClose, children }: { x: number; y: number; onClose: () => void; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y, ready: false });
  useLayoutEffect(() => {
    const node = el.current; if (!node) return;
    const m = 8;
    // html{zoom:.9} on desktop: mouse + window sizes are in screen px, left/top are scaled by the zoom
    const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    const w = node.offsetWidth, h = node.offsetHeight, vw = window.innerWidth / z, vh = window.innerHeight / z;
    setPos({ x: Math.max(m, Math.min(x / z, vw - w - m)), y: Math.max(m, Math.min(y / z, vh - h - m)), ready: true });
  }, [x, y]);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (el.current && !el.current.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    // ignore the first moments (layout shifts / list refreshes right after opening) and scrolling inside the menu itself
    const t0 = Date.now();
    const away = () => { if (Date.now() - t0 > 400) onClose(); };
    const scrolled = (e: Event) => { if (el.current && e.target instanceof Node && el.current.contains(e.target)) return; away(); };
    document.addEventListener('mousedown', down, true); window.addEventListener('keydown', key);
    window.addEventListener('resize', away); window.addEventListener('blur', away); window.addEventListener('scroll', scrolled, true);
    return () => { document.removeEventListener('mousedown', down, true); window.removeEventListener('keydown', key); window.removeEventListener('resize', away); window.removeEventListener('blur', away); window.removeEventListener('scroll', scrolled, true); };
  }, [onClose]);
  return (
    <div ref={el} className="ctxm" role="menu" style={{ left: pos.x, top: pos.y, visibility: pos.ready ? 'visible' : 'hidden' }} onContextMenu={(e) => e.preventDefault()}>
      {children}
    </div>
  );
}
