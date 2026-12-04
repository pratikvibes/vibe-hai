'use client';
import { useCallback, useEffect, useRef } from 'react';

/* Drag-and-drop reordering that works with a mouse AND a finger (HTML5 drag-and-drop does not work on phones).
   - PC: press on a row and drag it up or down.
   - Phone / tablet: HOLD a row for a moment (it lifts + a tiny buzz), then drag. Let go without moving and the
     normal song menu opens, like before. Moving the finger before the hold finishes just scrolls the page.
   Rows opt in with data-srow={index}; the rows that share a parent are the sortable group.
   The list near the edge of the screen scrolls by itself while you drag. */
const HOLD = 380, SLOP_TOUCH = 10, SLOP_MOUSE = 5;
const zoomOf = () => { const z = parseFloat(getComputedStyle(document.documentElement).zoom); return z > 0 ? z : 1; };

function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement || document.documentElement) as HTMLElement;
}

export type Sortable = { down: (e: React.PointerEvent, i: number, onHold?: () => void) => void };

export function useSortable(enabled: boolean, onMove: (from: number, to: number) => void): Sortable {
  const cb = useRef(onMove); cb.current = onMove;
  const lock = useRef(false); // true while a row is held / dragged: stops the page from scrolling under the finger

  useEffect(() => {
    if (!enabled) return;
    const block = (e: TouchEvent) => { if (lock.current && e.cancelable) e.preventDefault(); };
    window.addEventListener('touchmove', block, { passive: false });
    return () => window.removeEventListener('touchmove', block);
  }, [enabled]);

  const down = useCallback((e: React.PointerEvent, i: number, onHold?: () => void) => {
    if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if ((e.target as HTMLElement).closest('.ib, input, textarea, select, a')) return; // real buttons keep working
    const row = e.currentTarget as HTMLElement;
    const touch = e.pointerType !== 'mouse';
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY, z = zoomOf();
    let mode: 'wait' | 'armed' | 'drag' = 'wait';
    let y = y0, timer: any = 0, raf = 0, s0 = 0, fpos = 0, tpos = 0, pitch = 0;
    let rows: HTMLElement[] = [], idxs: number[] = [], cen: number[] = [];
    let scroller: HTMLElement = row;

    const update = () => {
      const dy = (y - y0) + (scroller.scrollTop - s0);       // finger movement + how far the list scrolled meanwhile
      row.style.translate = `0 ${dy / z}px`;
      const dc = cen[fpos] + dy;
      let t = fpos;
      for (let k = 0; k < fpos; k++) if (dc < cen[k]) { t = k; break; }
      if (t === fpos) for (let k = rows.length - 1; k > fpos; k--) if (dc > cen[k]) { t = k; break; }
      tpos = t;
      rows.forEach((r, k) => {
        if (k === fpos) return;
        const sh = fpos < t && k > fpos && k <= t ? -pitch : fpos > t && k >= t && k < fpos ? pitch : 0;
        r.style.translate = sh ? `0 ${sh / z}px` : '';
      });
    };
    const tick = () => {
      if (mode !== 'drag') return;
      const doc = scroller === document.scrollingElement || scroller === document.documentElement;
      const box = doc ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
      const edge = 70; let v = 0;
      if (y < box.top + edge) v = -Math.ceil((box.top + edge - y) / 5);
      else if (y > box.bottom - edge) v = Math.ceil((y - (box.bottom - edge)) / 5);
      if (v) scroller.scrollTop += Math.max(-18, Math.min(18, v));
      update();
      raf = requestAnimationFrame(tick);
    };
    const begin = () => {
      mode = 'drag'; lock.current = true; clearTimeout(timer);
      const parent = row.parentElement; if (!parent) return;
      rows = Array.from(parent.querySelectorAll<HTMLElement>(':scope > [data-srow]'));
      idxs = rows.map((r) => +(r.dataset.srow as string));
      fpos = tpos = rows.indexOf(row);
      const rc = rows.map((r) => r.getBoundingClientRect());
      cen = rc.map((r) => r.top + r.height / 2);
      const gapTo = fpos + 1 < rc.length ? rc[fpos + 1].top - rc[fpos].bottom : fpos > 0 ? rc[fpos].top - rc[fpos - 1].bottom : 0;
      pitch = rc[fpos].height + Math.max(0, Math.min(16, gapTo));
      scroller = scrollerOf(row); s0 = scroller.scrollTop;
      row.classList.remove('lift'); row.classList.add('drag');
      document.body.classList.add('is-sorting');
      try { row.setPointerCapture(id); } catch {}
      raf = requestAnimationFrame(tick);
    };
    const cleanup = () => {
      clearTimeout(timer); cancelAnimationFrame(raf); lock.current = false;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
      row.classList.remove('lift', 'drag'); document.body.classList.remove('is-sorting');
      try { row.releasePointerCapture(id); } catch {}
    };
    const reset = () => { // put every row back without an animation, the real order is about to render
      rows.forEach((r) => { r.style.transition = 'none'; r.style.translate = ''; });
      requestAnimationFrame(() => rows.forEach((r) => { r.style.transition = ''; }));
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      y = ev.clientY;
      const d = Math.hypot(ev.clientX - x0, ev.clientY - y0);
      if (mode === 'wait') { if (touch) { if (d > SLOP_TOUCH) cleanup(); } else if (d > SLOP_MOUSE) begin(); }
      else if (mode === 'armed' && d > 6) begin();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const m = mode, from = idxs[fpos], to = idxs[tpos];
      if (m === 'drag') {
        const stop = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; // the drop is not a click on a song
        window.addEventListener('click', stop, true); setTimeout(() => window.removeEventListener('click', stop, true), 60);
        reset();
      }
      cleanup();
      if (m === 'drag' && from !== to) cb.current(from, to);
      else if (m === 'armed') onHold?.();
    };
    const cancel = (ev: PointerEvent) => { if (ev.pointerId !== id) return; if (mode === 'drag') reset(); cleanup(); };

    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
    if (touch) {
      timer = setTimeout(() => {
        mode = 'armed'; lock.current = true; row.classList.add('lift');
        try { navigator.vibrate?.(12); } catch {}
      }, HOLD);
    }
  }, [enabled]);

  return { down };
}
