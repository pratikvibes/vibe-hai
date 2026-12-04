'use client';
import { useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import { Dialog } from './Views';
import { BackgroundPlayer, isNative } from '@/lib/native';

/* Android app only (renders nothing in a browser).
   1) keeps a foreground service + media notification in sync with the song, so music continues with the screen locked
   2) sends notification / lock-screen buttons (play, pause, next, previous, seek) back to the player
   3) asks once for the settings background play needs: notifications + unrestricted battery */
export default function NativeBridge() {
  const { track, playing, cur, dur, toggle, next, prev, seekTo } = useApp();
  const r = useRef<any>({}); r.current = { playing, cur, dur, toggle, next, prev, seekTo };
  const sent = useRef({ pos: 0, at: 0, playing: false });
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false);

  useEffect(() => { // buttons in the notification / lock screen / headset
    if (!isNative()) return;
    let h: { remove: () => void } | undefined, dead = false;
    BackgroundPlayer.addListener('action', (e) => {
      const c = r.current;
      if (e.action === 'play' && !c.playing) c.toggle();
      else if (e.action === 'pause' && c.playing) c.toggle();
      else if (e.action === 'next') c.next();
      else if (e.action === 'prev') c.prev();
      else if (e.action === 'seek' && typeof e.position === 'number') c.seekTo(e.position);
    }).then((x) => { if (dead) x.remove(); else h = x; }).catch(() => {});
    return () => { dead = true; h?.remove(); };
  }, []);

  const push = () => {
    const c = r.current; if (!track) return;
    sent.current = { pos: c.cur, at: Date.now(), playing: c.playing };
    BackgroundPlayer.update({ title: track.title, artist: track.artist, thumb: track.thumb || '', playing: c.playing, position: c.cur, duration: c.dur || track.duration || 0 }).catch(() => {});
  };
  useEffect(() => { // new song, play / pause, or the length became known
    if (!isNative()) return;
    if (!track) { BackgroundPlayer.stop().catch(() => {}); return; }
    push();
  }, [track?.id, playing, Math.round(dur)]); // eslint-disable-line
  useEffect(() => { // the person seeked: tell the notification's progress bar
    if (!isNative() || !track) return;
    const s = sent.current, expect = s.pos + (s.playing ? (Date.now() - s.at) / 1000 : 0);
    if (Math.abs(cur - expect) > 2.5) push();
  }, [cur]); // eslint-disable-line

  useEffect(() => { // first time something plays: check the settings and ask once
    if (!isNative() || !playing) return;
    try { if (localStorage.getItem('vh_bgask') === '1') return; } catch {}
    BackgroundPlayer.status().then((s) => { if (!s.notifications || !s.battery) setAsk(true); }).catch(() => {});
  }, [playing]);

  const done = () => { try { localStorage.setItem('vh_bgask', '1'); } catch {} setAsk(false); };
  const allow = async () => {
    setBusy(true);
    try {
      const n = await BackgroundPlayer.requestNotifications();
      if (!n.granted) { await BackgroundPlayer.openNotificationSettings(); setAsk(false); return; } // blocked earlier: ask again next launch
      const s = await BackgroundPlayer.status();
      if (!s.battery) await BackgroundPlayer.requestBattery();
      done();
    } catch { setAsk(false); } finally { setBusy(false); }
  };

  if (!ask) return null;
  return (
    <Dialog onClose={() => setAsk(false)} title="Background play" wide>
      <h3 className="dlg-title">Keep music playing</h3>
      <p className="mute small">To keep playing when the screen is locked or you switch apps, Vibe Hai needs two settings:</p>
      <p className="small"><b>1. Notifications</b> &mdash; shows the player with play, pause, next and previous.<br /><b>2. Battery: Unrestricted</b> &mdash; stops your phone from closing the app to save power.</p>
      <div className="dlg-actions">
        <button className="btn" onClick={done}>Not now</button>
        <button className="btn solid" onClick={allow} disabled={busy}>Allow</button>
      </div>
    </Dialog>
  );
}
