'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { useApp } from '@/components/AppProvider';

const SHORTCUTS = [
  { keys: ['Space'], sep: '', action: 'Play or pause' },
  { keys: ['Shift', '→'], sep: '+', action: 'Next song' },
  { keys: ['Shift', '←'], sep: '+', action: 'Previous song' },
  { keys: ['L'], sep: '', action: 'Like or unlike current song' },
  { keys: ['/'], sep: '', action: 'Focus search' },
  { keys: ['←', '→'], sep: '/', action: 'Seek backward or forward 5s (on seek bar)' },
];

export default function ShortcutsPage() {
  const { mob } = useApp();

  useEffect(() => {
    document.title = 'Keyboard shortcuts · Vibe Hai';
  }, []);

  return (
    <>
      <Link href="/more" className="back" style={{ marginTop: 0 }}>
        <Icon n="back" size={16} />
        More
      </Link>
      <h1 className="title">Keyboard shortcuts</h1>
      <p className="sub">Use your keyboard anywhere outside text inputs.</p>
      {mob && <p className="mute pad">Shortcuts need a keyboard.</p>}
      <div className="kbd-table">
        {SHORTCUTS.map((s) => (
          <div className="kbd-row" key={s.action}>
            <span>{s.action}</span>
            <span className="kbd-keys">
              {s.keys.map((k, idx) => (
                <span key={k} className="kbd-keys">
                  {idx > 0 && <span className="mute">{s.sep}</span>}
                  <kbd>{k}</kbd>
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
