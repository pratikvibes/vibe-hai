'use client';
import { useEffect, useState } from 'react';
import Icon from './Icon';
import { Dialog } from './Views';
import { fmt, parseTime } from '@/lib/types';
import type { AbLoop } from './AppProvider';

type Props = {
  ab: AbLoop;
  cur: number;
  dur: number;
  title?: string;
  onSetAb: (next: Partial<AbLoop>, jumpIfOutside?: boolean) => void;
  onClearAb: () => void;
  onToggleAb: () => void;
  onSeekTo: (sec: number) => void;
  onClose: () => void;
};

export default function AbLoopDialog({ ab, cur, dur, title, onSetAb, onClearAb, onToggleAb, onSeekTo, onClose }: Props) {
  const [startText, setStartText] = useState(() => (ab.start !== null ? fmt(ab.start) : ''));
  const [endText, setEndText] = useState(() => (ab.end !== null ? fmt(ab.end) : ''));
  const [err, setErr] = useState('');

  useEffect(() => {
    setStartText(ab.start !== null ? fmt(ab.start) : '');
    setEndText(ab.end !== null ? fmt(ab.end) : '');
    setErr('');
  }, [ab.start, ab.end]);

  const maxSec = dur > 0 ? Math.floor(dur) : 0;
  const parsedStart = parseTime(startText);
  const parsedEnd = parseTime(endText);
  const hasBoth = parsedStart !== null && parsedEnd !== null;
  const validRange = hasBoth && parsedEnd > parsedStart && (!dur || parsedEnd <= dur + 0.5);

  const validateAndApply = (sRaw: string, eRaw: string, active = true, jump = true) => {
    const s = parseTime(sRaw);
    const e = parseTime(eRaw);
    if (s === null || e === null) {
      setErr('Enter timestamps like 0:45 or 1:30');
      return false;
    }
    if (dur > 0 && (s >= dur || e > dur + 0.5)) {
      setErr(`Keep timestamps within ${fmt(dur)}`);
      return false;
    }
    if (e <= s) {
      setErr('End time must be after start time');
      return false;
    }
    setErr('');
    onSetAb({ start: s, end: Math.min(e, dur || e), active }, jump);
    return true;
  };

  const stampStart = () => {
    const now = Math.floor(cur);
    const sStr = fmt(now);
    setStartText(sStr);
    setErr('');
    const e = parseTime(endText);
    if (e !== null && e > now) {
      onSetAb({ start: now, end: e, active: true }, false);
    } else {
      onSetAb({ start: now, end: null, active: false }, false);
    }
  };

  const stampEnd = () => {
    const now = Math.max(1, Math.floor(cur));
    const eStr = fmt(now);
    setEndText(eStr);
    const s = parseTime(startText);
    if (s !== null && now > s) {
      setErr('');
      onSetAb({ start: s, end: now, active: true }, true);
    } else if (s === null) {
      setStartText('0:00');
      setErr('');
      onSetAb({ start: 0, end: now, active: true }, true);
    } else {
      setErr('End time must be after start time');
    }
  };

  const nudge = (which: 'start' | 'end', delta: number) => {
    const base = which === 'start' ? (parseTime(startText) ?? Math.floor(cur)) : (parseTime(endText) ?? Math.floor(cur));
    const nextSec = Math.max(0, maxSec ? Math.min(maxSec, Math.round(base + delta)) : Math.round(base + delta));
    const nextStr = fmt(nextSec);
    if (which === 'start') {
      setStartText(nextStr);
      const e = parseTime(endText);
      if (e !== null && e > nextSec) {
        setErr('');
        onSetAb({ start: nextSec, end: e, active: ab.active }, false);
      } else {
        onSetAb({ start: nextSec, active: false }, false);
      }
    } else {
      setEndText(nextStr);
      const s = parseTime(startText);
      if (s !== null && nextSec > s) {
        setErr('');
        onSetAb({ start: s, end: nextSec, active: ab.active }, false);
      } else {
        onSetAb({ end: nextSec, active: false }, false);
      }
    }
  };

  const handleToggle = () => {
    if (ab.active) {
      onToggleAb();
      return;
    }
    if (ab.start !== null && ab.end !== null && ab.end > ab.start) {
      onToggleAb();
      return;
    }
    validateAndApply(startText, endText, true, true);
  };

  const handleApplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateAndApply(startText, endText, true, true)) {
      const s = parseTime(startText);
      if (s !== null) onSeekTo(s);
      onClose();
    }
  };

  const spanSec = validRange && parsedStart !== null && parsedEnd !== null ? Math.round(parsedEnd - parsedStart) : 0;

  return (
    <Dialog onClose={onClose} title="Loop song section" wide>
      <div className="ab-head">
        <div>
          <h3 className="dlg-title">Loop section</h3>
          <p className="mute small ab-sub">{title || 'Repeat a custom interval'}</p>
        </div>
        <button
          type="button"
          className={'switch' + (ab.active ? ' on' : '')}
          role="switch"
          aria-checked={ab.active}
          aria-label={ab.active ? 'Turn section loop off' : 'Turn section loop on'}
          disabled={!validRange && !ab.active}
          onClick={handleToggle}
        >
          <i />
        </button>
      </div>

      <form className="ab-form" onSubmit={handleApplySubmit}>
        <div className="ab-grid">
          <div className="ab-box">
            <label className="ab-lbl" htmlFor="ab-start-in">Start</label>
            <input
              id="ab-start-in"
              className="ab-in"
              type="text"
              inputMode="text"
              placeholder="0:00"
              value={startText}
              onChange={(e) => { setStartText(e.target.value); setErr(''); }}
              aria-label="Loop start timestamp"
            />
            <div className="ab-mini">
              <button type="button" className="ab-nudge" onClick={() => nudge('start', -1)} aria-label="Start minus 1 second">&minus;1s</button>
              <button type="button" className="ab-stamp" onClick={stampStart} title={`Stamp current time (${fmt(cur)})`}>
                Use {fmt(cur)}
              </button>
              <button type="button" className="ab-nudge" onClick={() => nudge('start', 1)} aria-label="Start plus 1 second">+1s</button>
            </div>
          </div>

          <div className="ab-box">
            <label className="ab-lbl" htmlFor="ab-end-in">End</label>
            <input
              id="ab-end-in"
              className="ab-in"
              type="text"
              inputMode="text"
              placeholder={dur > 0 ? fmt(dur) : '1:00'}
              value={endText}
              onChange={(e) => { setEndText(e.target.value); setErr(''); }}
              aria-label="Loop end timestamp"
            />
            <div className="ab-mini">
              <button type="button" className="ab-nudge" onClick={() => nudge('end', -1)} aria-label="End minus 1 second">&minus;1s</button>
              <button type="button" className="ab-stamp" onClick={stampEnd} title={`Stamp current time (${fmt(cur)})`}>
                Use {fmt(cur)}
              </button>
              <button type="button" className="ab-nudge" onClick={() => nudge('end', 1)} aria-label="End plus 1 second">+1s</button>
            </div>
          </div>
        </div>

        {err ? (
          <p className="fe" role="alert"><Icon n="warn" size={14} />{err}</p>
        ) : validRange && parsedStart !== null && parsedEnd !== null ? (
          <p className="ab-meta">
            <span>{ab.active ? 'Active' : 'Ready'}</span>
            <span aria-hidden="true">&middot;</span>
            <span>{fmt(parsedStart)} &ndash; {fmt(parsedEnd)}</span>
            <span aria-hidden="true">&middot;</span>
            <span>{spanSec}s segment</span>
          </p>
        ) : (
          <p className="mute small">Type timestamps (e.g. 1:10) or stamp while listening.</p>
        )}

        <div className="dlg-actions">
          {(ab.start !== null || ab.end !== null || startText || endText) && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                onClearAb();
                setStartText('');
                setEndText('');
                setErr('');
              }}
            >
              Clear
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button type="submit" className="btn solid" disabled={!startText.trim() || !endText.trim()}>
            Loop &amp; play
          </button>
        </div>
      </form>
    </Dialog>
  );
}
