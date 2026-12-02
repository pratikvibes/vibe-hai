/* Keeps music going when you switch browser tabs or lock the screen.
   Browsers treat a page that is playing a real <audio> element as "media", so it is not frozen or
   throttled in the background and phones show lock-screen controls. YouTube's player lives in a tiny
   hidden iframe, so on its own the browser may pause it when the tab is hidden. This plays one second of
   pure silence on a loop next to it. It is silent, so nothing is heard and no data is used. */

function silentWav(): string {
  const rate = 8000, n = rate; // 1 second, 8-bit mono; 128 is the middle value = silence
  const buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

/** onExternalPause runs when the browser or a headset pauses the audio, not when we do. */
export function createKeepAlive(onExternalPause: () => void) {
  let el: HTMLAudioElement | null = null, ours = false;
  const get = () => {
    if (el || typeof window === 'undefined') return el;
    try {
      el = new Audio(silentWav()); el.loop = true; el.preload = 'auto';
      el.addEventListener('pause', () => { if (ours) { ours = false; return; } onExternalPause(); });
    } catch { el = null; }
    return el;
  };
  return {
    start() { const a = get(); if (a && a.paused) a.play().catch(() => {}); },
    stop() { if (el && !el.paused) { ours = true; el.pause(); } },
  };
}
