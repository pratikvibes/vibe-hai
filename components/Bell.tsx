'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon';
import { Dialog } from './Views';
import { SkelActivity } from './Skeletons';
import { api } from '@/lib/types';

const ICON: Record<string, string> = { playlist_created: 'plus', playlist_deleted: 'trash', followed_you: 'user', you_followed: 'check', collab_joined: 'library', collab_added_you: 'library' };
const when = (iso: string) => { const m = Math.floor((Date.now() - new Date(iso).getTime()) / 6e4); return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`; };

function Line({ a }: { a: any }) {
  const who = <b>@{a.actor}</b>, pl = <b>&ldquo;{a.playlist_name}&rdquo;</b>;
  switch (a.kind) {
    case 'playlist_created': return <>You created {pl}</>;
    case 'playlist_deleted': return <>You deleted {pl}</>;
    case 'followed_you': return <>{who} started following you</>;
    case 'you_followed': return <>You started following {who}</>;
    case 'collab_joined': return <>{who} joined {pl} as a collaborator</>;
    case 'collab_added_you': return <>{who} added you to {pl} as a collaborator</>;
  }
  return null;
}
const href = (a: any) => a.kind === 'followed_you' || a.kind === 'you_followed' ? (a.actor ? '/u/' + encodeURIComponent(a.actor) : '') : a.playlist_exists ? '/playlist/' + a.playlist_id : '';

/* Bell: activity of the last 30 days (playlists you made or deleted, follows, collaborators) */
export default function Bell() {
  const [n, setN] = useState(0); const [open, setOpen] = useState(false); const [items, setItems] = useState<any[] | null>(null);
  const count = useCallback(async () => { const d = await api('/api/activity?count=1'); if (typeof d.unread === 'number') setN(d.unread); }, []);

  useEffect(() => {
    count(); const t = setInterval(() => { if (document.visibilityState === 'visible') count(); }, 60000);
    window.addEventListener('focus', count); return () => { clearInterval(t); window.removeEventListener('focus', count); };
  }, [count]);

  const show = async () => {
    setOpen(true); setItems(null);
    const d = await api('/api/activity'); setItems(d.items || []);
    if (d.unread) { await api('/api/activity', 'POST'); setN(0); }
  };

  return (
    <>
      <button className="bell" onClick={show} aria-label={n ? 'Activity, unread' : 'Activity'} aria-haspopup="dialog"><Icon n="bell" size={22} />{n > 0 && <i className="bell-dot" aria-hidden="true" />}</button>
      {open && (
        <Dialog onClose={() => setOpen(false)} title="Activity" wide pop>
          <div className="act-h"><h3 className="dlg-title">Activity</h3><span className="mute small">Last 30 days</span></div>
          {!items ? <SkelActivity /> : !items.length ? <p className="mute pad act-e">Nothing yet. Playlists, follows and collaborators show up here.</p> : (
            <ul className="act">
              {items.map((a) => {
                const h = href(a), body = (<><span className="ai"><Icon n={ICON[a.kind] || 'note'} size={16} /></span><span className="at"><Line a={a} /></span><time>{when(a.created_at)}</time></>);
                return <li key={a.id} className={a.fresh ? 'new' : ''}>{h ? <Link href={h} onClick={() => setOpen(false)}>{body}</Link> : <div>{body}</div>}</li>;
              })}
            </ul>
          )}
        </Dialog>
      )}
    </>
  );
}
