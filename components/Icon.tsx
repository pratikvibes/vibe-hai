import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  play: <path d="M7 4.5v15l12.5-7.5z" />,
  pause: <><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></>,
  next: <><path d="M6 5l10.5 7L6 19z" /><path d="M19 5v14" /></>,
  prev: <><path d="M18 5L7.5 12 18 19z" /><path d="M5 5v14" /></>,
  shuffle: <><path d="M3 7h3.5c3 0 4 2 5.5 5s2.5 5 5.5 5H21" /><path d="M3 17h3.5c1.5 0 2.5-.6 3.4-1.7M13.5 8.3C14.4 7.4 15.5 7 17 7h4" /><path d="M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5" /></>,
  repeat: <><path d="M17 3l3 3-3 3" /><path d="M4 11V9a3 3 0 013-3h13" /><path d="M7 21l-3-3 3-3" /><path d="M20 13v2a3 3 0 01-3 3H4" /></>,
  repeat1: <><path d="M17 3l3 3-3 3" /><path d="M4 11V9a3 3 0 013-3h13" /><path d="M7 21l-3-3 3-3" /><path d="M20 13v2a3 3 0 01-3 3H4" /><path d="M11 10.5l1.5-1v6" /></>,
  heart: <path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0112 7.3a4.4 4.4 0 018 2.6c0 5.8-8 10.6-8 10.6z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  bell: <path d="M6 9a6 6 0 1112 0c0 5 2 6.5 2 6.5H4S6 14 6 9zM10 19a2 2 0 004 0" />,
  queue: <><rect x="4" y="4.5" width="16" height="5" rx="2.5" /><path d="M4 14h16M4 19h16" /></>,
  list: <><path d="M4 6h16M4 12h16M4 18h9" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  home: <path d="M4 11l8-7 8 7v8.5a.5.5 0 01-.5.5H15v-6H9v6H4.5a.5.5 0 01-.5-.5z" />,
  lyrics: <><circle cx="15.5" cy="8.5" r="3.8" /><rect x="7.5" y="9" width="4.6" height="11" rx="2.3" transform="rotate(45 9.8 14.5)" /></>,
  stats: <path d="M5 20V11M12 20V4M19 20v-6" />,
  import: <><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19.5h14" /></>,
  more: <><circle cx="5" cy="12" r="1.5" fill="currentColor" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /><circle cx="19" cy="12" r="1.5" fill="currentColor" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  trash: <path d="M4 7h16M10 7V4h4v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6" />,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>,
  up: <path d="M6 14l6-6 6 6" />,
  down: <path d="M6 10l6 6 6-6" />,
  grip: <><circle cx="9" cy="6" r="1.3" fill="currentColor" /><circle cx="15" cy="6" r="1.3" fill="currentColor" /><circle cx="9" cy="12" r="1.3" fill="currentColor" /><circle cx="15" cy="12" r="1.3" fill="currentColor" /><circle cx="9" cy="18" r="1.3" fill="currentColor" /><circle cx="15" cy="18" r="1.3" fill="currentColor" /></>,
  logout: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeoff: <path d="M3 3l18 18M10.6 5.2A9.6 9.6 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.1 4M6.5 6.7C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 004.2 4.2" />,
  vol: <><path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" /><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11" /></>,
  mute: <><path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>,
  mic: <><circle cx="15.5" cy="8.5" r="3.8" /><rect x="7.5" y="9" width="4.6" height="11" rx="2.3" transform="rotate(45 9.8 14.5)" /></>,
  nowview: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /><path d="M17 9h.5M17 12h.5M17 15h.5" /></>,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  check: <><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" /><path d="M7.8 12.3l2.9 2.9 5.5-5.8" stroke="var(--accent-ink)" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  recents: <path d="M4 6h16M4 12h16M4 18h10" />,
  expand: <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />,
  note: <path d="M9 18V6l10-2v12M9 18a2.5 2.5 0 11-2.5-2.5A2.5 2.5 0 019 18zm10-2a2.5 2.5 0 11-2.5-2.5A2.5 2.5 0 0119 16z" />,
  library: <path d="M5 4v16M10 4v16M14.5 5.5l4.5 14.5" />,
  gear: <><path d="M12.2 2h-.4a2 2 0 00-2 2v.2a2 2 0 01-1 1.7l-.4.3a2 2 0 01-2 0l-.2-.1a2 2 0 00-2.7.7l-.2.4a2 2 0 00.7 2.7l.2.1a2 2 0 011 1.7v.5a2 2 0 01-1 1.7l-.2.1a2 2 0 00-.7 2.7l.2.4a2 2 0 002.7.7l.2-.1a2 2 0 012 0l.4.3a2 2 0 011 1.7v.2a2 2 0 002 2h.4a2 2 0 002-2v-.2a2 2 0 011-1.7l.4-.3a2 2 0 012 0l.2.1a2 2 0 002.7-.7l.2-.4a2 2 0 00-.7-2.7l-.2-.1a2 2 0 01-1-1.7v-.5a2 2 0 011-1.7l.2-.1a2 2 0 00.7-2.7l-.2-.4a2 2 0 00-2.7-.7l-.2.1a2 2 0 01-2 0l-.4-.3a2 2 0 01-1-1.7V4a2 2 0 00-2-2z" /><circle cx="12" cy="12" r="3" /></>,
  left: <path d="M14 6l-6 6 6 6" />,
  right: <path d="M10 6l6 6-6 6" />,
  warn: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></>,
  keys: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></>,
  user: <><circle cx="12" cy="8.5" r="3.6" /><path d="M4.5 20a7.5 7.5 0 0115 0" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V8a4 4 0 018 0v2.5" /></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  data: <><ellipse cx="12" cy="6" rx="7" ry="2.8" /><path d="M5 6v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-6" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  download: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.6" /><path d="M12 7.5v6M9.3 11l2.7 2.7 2.7-2.7" /><path d="M10.5 18h3" /></>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2.4" /><path d="M11 18h2" /></>,
  image: <><rect x="4" y="5" width="16" height="14" rx="1.5" /><circle cx="9" cy="10" r="1.6" /><path d="M5 17l5-4.5 3.5 3L16 13l4 4" /></>,
};

export default function Icon({ n, size = 20, solid = false }: { n: string; size?: number; solid?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill={solid ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[n]}
    </svg>
  );
}