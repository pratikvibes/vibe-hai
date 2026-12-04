'use client';
import { useId } from 'react';

/* A vinyl record like the website icon: the black grooved disc sits exactly in the centre of its square,
   the song's cover is the label, and a silver tonearm lowers onto the record while music plays and lifts off when paused.
   Only the disc spins; the gloss stays still. Styles: "Record" in app/globals.css. */

type P = {
  track?: { id: string; title: string; thumb: string } | null;
  playing: boolean;
  // kept so existing callers keep working
  cur?: number; dur?: number; no?: number; buttons?: boolean;
  onToggle?: () => void; onPrev?: () => void; onNext?: () => void;
};

/* Tonearm drawn like the one in the website icon (silver arm, round pivot cap, cartridge). It shares the same
   512 x 512 box as the record, so the needle lands in the same place at any size. */
export function Tonearm() {
  const u = 'ta' + useId().replace(/[^a-zA-Z0-9]/g, '');   // unique ids: several players can be on one page
  return (
    <svg className="cdp-arm" viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        <linearGradient id={u + 'm'} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#CFCCC2" /><stop offset=".35" stopColor="#FFFFFF" /><stop offset=".7" stopColor="#E9E6DC" /><stop offset="1" stopColor="#B9B6AB" /></linearGradient>
        <linearGradient id={u + 'v'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#C9C6BB" /></linearGradient>
        <radialGradient id={u + 'c'} cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".6" stopColor="#E4E1D6" /><stop offset="1" stopColor="#A9A69B" /></radialGradient>
        <linearGradient id={u + 'g'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FF5A45" /><stop offset=".5" stopColor="#E8456B" /><stop offset="1" stopColor="#2FC2A8" /></linearGradient>
      </defs>
      <circle cx="432" cy="86" r="32" fill="#15151B" stroke="#2A2A34" strokeWidth="3" />
      <g className="arm">
        <path d="M432 86L418 262L342 350" fill="none" stroke="#9B988D" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M432 86L418 262L342 350" fill="none" stroke={`url(#${u}m)`} strokeWidth="13.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M428.5 100L414.5 254" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".75" />
        <path d="M413 270L340 344" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".6" />
        <circle cx="432" cy="86" r="22" fill={`url(#${u}c)`} stroke="#8A877C" strokeWidth="1.2" />
        <circle cx="432" cy="86" r="13" fill="none" stroke="#9B988D" strokeWidth="1" />
        <circle cx="432" cy="86" r="6.5" fill="#6F6C63" /><path d="M428.2 82.2l7.6 7.6" stroke="#2A2A34" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="418" cy="262" r="10" fill={`url(#${u}c)`} stroke="#8A877C" strokeWidth="1.2" /><circle cx="418" cy="262" r="3.4" fill="#6F6C63" />
        <g transform="translate(327.6 366.7) rotate(130.8)">
          <rect x="-30" y="-15" width="60" height="30" rx="10" fill="#9B988D" /><rect x="-28.5" y="-13.5" width="57" height="27" rx="9" fill={`url(#${u}v)`} />
          <rect x="-6" y="-8" width="26" height="16" rx="4" fill="#15151B" /><rect x="-4" y="-6" width="22" height="3" rx="1.5" fill={`url(#${u}g)`} />
          <circle cx="-17" cy="0" r="3" fill="#8A877C" /><circle cx="-17" cy="0" r="1.1" fill="#2A2A34" />
          <rect x="22" y="-2" width="9" height="4" rx="2" fill="#6F6C63" />
        </g>
      </g>
    </svg>
  );
}

export default function CdPlayer({ track, playing }: P) {
  return (
    <div className={'cdp' + (playing ? ' on' : '') + (track ? '' : ' blank')} role="img" aria-label={track ? `Now playing: ${track.title}` : 'No record'}>
      <div className="cdp-body">
        {track && (
          <div className="cdp-disc" key={track.id}>
            <div className="cdp-spin">
              <i className="cdp-grooves" />
              <div className="cdp-art" style={{ backgroundImage: `url("${track.thumb}")` }} />
            </div>
            <i className="cdp-hub" /><i className="cdp-sheen" />
          </div>
        )}
      </div>
      {track && <Tonearm />}
    </div>
  );
}
