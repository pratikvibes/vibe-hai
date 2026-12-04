'use client';
import { useState } from 'react';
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
  const link = pl.is_public && pl.slug ? `${typeof window !== 'undefined' ? window.location.origin : ''}/p/${pl.slug}` : '';
  const refresh = async () => { await openList(pl.id); loadLists(); };

  const setPublic = async (v: boolean) => {
    if (v === !!pl.is_public) return;
    const d = await api('/api/playlists/' + pl.id, 'PATCH', { is_public: v }); if (d.error) return say(d.error);
    say(v ? 'Playlist is public' : 'Playlist is private'); refresh();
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
        <div className="seg" role="group" aria-label="Who can see this playlist">
          <button className={!pl.is_public ? 'on' : ''} aria-pressed={!pl.is_public} onClick={() => setPublic(false)}><Icon n="lock" size={16} />Private</button>
          <button className={pl.is_public ? 'on' : ''} aria-pressed={!!pl.is_public} onClick={() => setPublic(true)}><Icon n="eye" size={16} />Public</button>
        </div>
      )}
      {owner && <p className="mute small sh-note">{pl.is_public ? 'Anyone with the link can open it, and it shows on your profile.' : 'Only you and your collaborators can see it.'}</p>}
      {link && (
        <div className="linkbox">
          <input readOnly value={link} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
          <button className="btn solid sm" onClick={copy}>Copy</button>
          {typeof navigator !== 'undefined' && (navigator as any).share && <button className="btn sm" onClick={share}>Share</button>}
        </div>
      )}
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
