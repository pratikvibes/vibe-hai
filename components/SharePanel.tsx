'use client';
import { useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import { Dialog } from './Views';
import Icon from './Icon';
import { Avatar } from './People';
import { api } from '@/lib/types';

/* Visibility, share link and collaborators for one playlist. The owner controls everything; a collaborator can only see the list and leave. */
export default function SharePanel({ pl, onClose }: { pl: any; onClose: () => void }) {
  const { say, openList, loadLists, user } = useApp();
  const owner = pl.role === 'owner';
  const [name, setName] = useState(''); const [busy, setBusy] = useState(false);
  const fresh = pl.is_public && pl.slug ? `${typeof window !== 'undefined' ? window.location.origin : ''}/p/${pl.slug}` : '';
  const last = useRef(''); if (fresh) last.current = fresh;   // keep the link text while the box slides closed
  const link = fresh || last.current;
  const refresh = async () => { await openList(pl.id); loadLists(); };

  // Private <-> Public is shown at once (the switch slides, the link box opens / closes) and the server catches up behind it
  const [pub, setPub] = useState(!!pl.is_public); const seq = useRef(0);
  useEffect(() => { setPub(!!pl.is_public); }, [pl.is_public]);
  const setPublic = async (v: boolean) => {
    if (v === pub) return;
    setPub(v); const mine = ++seq.current;
    const d = await api('/api/playlists/' + pl.id, 'PATCH', { is_public: v });
    if (d.error) { if (mine === seq.current) setPub(!v); return say(d.error); }
    say(v ? 'Playlist is public' : 'Playlist is private');
    if (mine === seq.current) refresh();
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); say('Link copied'); } catch { say('Could not copy. Select the link and copy it.'); } };
  const share = async () => { try { await (navigator as any).share({ title: pl.name, url: link }); } catch {} };
  const add = async () => {
    if (!name.trim()) return; setBusy(true);
    const d = await api(`/api/playlists/${pl.id}/collabs`, 'POST', { username: name }); setBusy(false);
    if (d.error) return say(d.error); setName(''); say(`@${d.user.username} can now add songs`); refresh();
  };
  const remove = async (uid: number, self = false) => {
    const d = await api(`/api/playlists/${pl.id}/collabs?user=${uid}`, 'DELETE'); if (d.error) return say(d.error);
    if (self) { onClose(); loadLists(); window.location.assign('/library'); return; } refresh();
  };

  return (
    <Dialog onClose={onClose} title="Share playlist" wide>
      <h3 className="dlg-title">Share &ldquo;{pl.name}&rdquo;</h3>
      {owner && (
        <div className={'seg sl' + (pub ? ' pub' : '')} role="group" aria-label="Who can see this playlist">
          <i className="seg-ind" aria-hidden="true" />
          <button className={!pub ? 'on' : ''} aria-pressed={!pub} onClick={() => setPublic(false)}><Icon n="lock" size={16} />Private</button>
          <button className={pub ? 'on' : ''} aria-pressed={pub} onClick={() => setPublic(true)}><Icon n="eye" size={16} />Public</button>
        </div>
      )}
      {owner && (
        <div className="sh-swap" aria-live="polite">
          <p className={'mute small sh-note' + (!pub ? ' on' : '')}>Only you and your collaborators can see it.</p>
          <p className={'mute small sh-note' + (pub ? ' on' : '')}>Anyone with the link can open it, and it shows on your profile.</p>
        </div>
      )}
      <div className={'collapse' + (pub ? ' open' : '')} aria-hidden={!pub}>
        <div>
          <div className="linkbox">
            <input readOnly value={link || 'Creating link...'} aria-label="Share link" tabIndex={pub ? 0 : -1} onFocus={(e) => e.currentTarget.select()} />
            <button className="btn solid sm" onClick={copy} disabled={!link} tabIndex={pub ? 0 : -1}>Copy</button>
            {typeof navigator !== 'undefined' && (navigator as any).share && <button className="btn sm" onClick={share} disabled={!link} tabIndex={pub ? 0 : -1}>Share</button>}
          </div>
        </div>
      </div>
      <h4 className="sh-h">Collaborators</h4>
      <p className="mute small sh-note">Collaborators can add and remove songs. Only you can rename, delete or change who sees it.</p>
      <div className="plist">
        <div className="person static"><Avatar u={pl.owner} size={40} /><span className="info"><b>{pl.owner.display_name || pl.owner.username}</b><span>@{pl.owner.username} &middot; Owner</span></span></div>
        {pl.collabs.map((c: any) => (
          <div className="person static" key={c.id}>
            <Avatar u={c} size={40} /><span className="info"><b>{c.display_name || c.username}</b><span>@{c.username} &middot; Collaborator</span></span>
            {owner && <button className="ib" onClick={() => remove(c.id)} aria-label={`Remove ${c.username}`}><Icon n="x" size={16} /></button>}
            {!owner && c.username === user.username && <button className="btn sm" onClick={() => remove(c.id, true)}>Leave</button>}
          </div>
        ))}
      </div>
      {owner && (
        <div className="linkbox add">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Add by username" aria-label="Collaborator username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          <button className="btn solid sm" disabled={busy || !name.trim()} onClick={add}>Add</button>
        </div>
      )}
      <div className="dlg-actions"><button className="btn" onClick={onClose}>Done</button></div>
    </Dialog>
  );
}