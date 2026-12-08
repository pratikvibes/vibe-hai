'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import Icon from './Icon';
import { api, fmtJoined } from '@/lib/types';
import { gradientFor } from '@/lib/cover';

export type Person = { id: number; username: string; display_name?: string | null; avatar?: string | null; joined?: string | null; followers?: number; following?: boolean; me?: boolean };

export function Avatar({ u, size = 48 }: { u: { username: string; display_name?: string | null; avatar?: string | null }; size?: number }) {
  const shown = u.display_name || u.username || '?';
  return (
    <span className={'pav' + (u.avatar ? ' img' : '')} style={{ width: size, height: size, fontSize: size * 0.42, ...(u.avatar ? { backgroundImage: `url("${u.avatar}")` } : { backgroundImage: gradientFor(u.username || 'user') }) }} aria-hidden="true">
      {!u.avatar && (shown[0] || '?').toUpperCase()}
    </span>
  );
}

export function FollowBtn({ username, on, onChange, size = 'sm' }: { username: string; on: boolean; onChange: (v: boolean) => void; size?: 'sm' | '' }) {
  const { say } = useApp(); const [busy, setBusy] = useState(false);
  return (
    <button className={'btn' + (on ? '' : ' solid') + (size ? ' ' + size : '')} aria-pressed={on} disabled={busy} onClick={async (e) => {
      e.preventDefault(); e.stopPropagation(); setBusy(true);
      const d = await api(`/api/people/${encodeURIComponent(username)}/follow`, on ? 'DELETE' : 'POST');
      setBusy(false); if (d.error) return say(d.error); onChange(!on);
    }}>{on ? 'Following' : 'Follow'}</button>
  );
}

export function PersonRow({ p, onToggle }: { p: Person; onToggle?: (v: boolean) => void }) {
  const [on, setOn] = useState(!!p.following);
  useEffect(() => setOn(!!p.following), [p.following]);
  const joined = fmtJoined(p.joined);
  return (
    <Link className="person" href={'/u/' + encodeURIComponent(p.username)}>
      <Avatar u={p} />
      <span className="info">
        <b>{p.display_name || p.username}</b>
        <span>@{p.username}{typeof p.followers === 'number' ? ` \u00b7 ${p.followers} ${p.followers === 1 ? 'follower' : 'followers'}` : ''}{joined ? ` \u00b7 Joined ${joined}` : ''}</span>
      </span>
      {!p.me && <FollowBtn username={p.username} on={on} onChange={(v) => { setOn(v); onToggle?.(v); }} />}
    </Link>
  );
}

/* People tab of Search: matches usernames and display names */
export function PeopleResults({ text }: { text: string }) {
  const [list, setList] = useState<Person[] | null>(null); const [err, setErr] = useState(false); const seq = useRef(0);
  useEffect(() => {
    if (!text) { setList(null); return; }
    const my = ++seq.current; setList(null); setErr(false);
    const t = setTimeout(async () => {
      const d = await api('/api/people?q=' + encodeURIComponent(text));
      if (my !== seq.current) return; if (d.error) setErr(true); else setList(d.people || []);
    }, 180);
    return () => clearTimeout(t);
  }, [text]);
  if (!text) return <p className="mute pad">Type a username in the search box to find people, follow them and see their public playlists.</p>;
  if (err) return <p className="mute pad">Could not search people. Try again.</p>;
  if (!list) return <div className="plist" aria-busy="true">{[0, 1, 2, 3].map((i) => <div className="person sk-p" key={i}><i className="sk" /><span className="info"><i className="sk l2" /><i className="sk l3" /></span></div>)}</div>;
  if (!list.length) return <p className="mute pad">No one found for &ldquo;{text}&rdquo;. Check the spelling of the username.</p>;
  return <div className="plist">{list.map((p) => <PersonRow key={p.id} p={p} />)}</div>;
}

export function Chev() { return <Icon n="right" size={18} />; }
