'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { useApp, useTitle } from '@/components/AppProvider';
import { Avatar, FollowBtn, PersonRow, type Person } from '@/components/People';
import { Cover, Empty, countOf } from '@/components/Rows';
import { Dialog } from '@/components/Views';
import { api, fmtJoined } from '@/lib/types';

export default function Profile() {
  const rawParam = String(useParams()?.username || '');
  let username = rawParam;
  try { username = decodeURIComponent(rawParam); } catch {}
  username = username.trim().replace(/^@/, '');
  const { user: viewer } = useApp();
  const [d, setD] = useState<any>(null); const [list, setList] = useState<'' | 'followers' | 'following'>(''); const [people, setPeople] = useState<Person[] | null>(null);
  const [follow, setFollow] = useState(false); const [fc, setFc] = useState(0); const [fing, setFing] = useState(0);
  useTitle(d?.user ? `${d.user.display_name || d.user.username} · Vibe Hai` : 'Profile · Vibe Hai');

  useEffect(() => {
    if (!username) { setD({ error: 'Not found' }); return; }
    let live = true; setD(null); setList('');
    api('/api/people/' + encodeURIComponent(username)).then((r) => {
      if (!live) return;
      setD(r || { error: 'Not found' });
      if (r && !r.error) { setFollow(!!r.is_following); setFc(r.followers || 0); setFing(r.following || 0); }
    });
    return () => { live = false; };
  }, [username]);

  useEffect(() => {
    if (!list || !username) return; let live = true; setPeople(null);
    api(`/api/people/${encodeURIComponent(username)}/follows?kind=${list}`).then((r) => { if (live) setPeople(r?.people || []); });
    return () => { live = false; };
  }, [list, username]);

  if (!d) return <div className="prof"><div className="prof-hero"><i className="sk pav-sk" /><div className="prof-t"><i className="sk l2" /><i className="sk l3" /></div></div></div>;
  if (d.error || !d.user) return <div className="notfound"><Empty title="User not found" body={`There is no one called @${username}.`} href="/search" action="Search people" /></div>;
  const u = d.user, shown = u.display_name || u.username, me = !!(d.me || (viewer && u.username === viewer.username));
  const joined = fmtJoined(u.joined);
  const playlists = Array.isArray(d.playlists) ? d.playlists : [];
  const openList = (k: 'followers' | 'following') => setList(list === k ? '' : k);

  return (
    <div className="prof">
      <div className="prof-hero" style={{ ['--pg' as any]: '' }}>
        <Avatar u={u} size={152} />
        <div className="prof-t">
          <span className="kicker">Profile</span>
          <h1 className="title">{shown}</h1>
          <p className="mute prof-h">@{u.username}{joined ? ` \u00b7 Joined ${joined}` : ''}</p>
          <p className="prof-c">
            <button onClick={() => openList('followers')} aria-haspopup="dialog" aria-expanded={list === 'followers'}><b>{fc}</b> {fc === 1 ? 'follower' : 'followers'}</button>
            <button onClick={() => openList('following')} aria-haspopup="dialog" aria-expanded={list === 'following'}><b>{fing}</b> following</button>
            <span><b>{playlists.length}</b> public {playlists.length === 1 ? 'playlist' : 'playlists'}</span>
          </p>
        </div>
        <div className="prof-a">
          {me ? <Link className="btn sm" href="/settings"><Icon n="edit" size={16} />Edit profile</Link>
            : <FollowBtn username={u.username} on={follow} size="" onChange={(v) => { setFollow(v); setFc((n) => Math.max(0, n + (v ? 1 : -1))); }} />}
        </div>
      </div>

      {list && (
        <Dialog wide onClose={() => setList('')} title={list === 'followers' ? 'Followers' : 'Following'}>
          <div className="ab-head">
            <h3 className="dlg-title">{list === 'followers' ? 'Followers' : 'Following'}</h3>
            <button type="button" className="ib" onClick={() => setList('')} aria-label="Close"><Icon n="x" size={18} /></button>
          </div>
          <div className="seg prof-seg" role="tablist" aria-label="Connections">
            <button type="button" role="tab" aria-selected={list === 'followers'} className={list === 'followers' ? 'on' : ''} onClick={() => setList('followers')}>
              Followers ({fc})
            </button>
            <button type="button" role="tab" aria-selected={list === 'following'} className={list === 'following' ? 'on' : ''} onClick={() => setList('following')}>
              Following ({fing})
            </button>
          </div>
          <div className="prof-dlg-list">
            {!people ? (
              <div className="plist" aria-busy="true">
                {[0, 1, 2].map((i) => <div className="person sk-p" key={i}><i className="sk" /><span className="info"><i className="sk l2" /><i className="sk l3" /></span></div>)}
              </div>
            ) : !people.length ? (
              <p className="mute pad">{list === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}</p>
            ) : (
              <div className="plist">
                {people.map((p) => (
                  <PersonRow
                    key={p.id}
                    p={p}
                    onToggle={(v) => {
                      if (me) setFing((n) => Math.max(0, n + (v ? 1 : -1)));
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </Dialog>
      )}

      <h2 className="sec">Public playlists</h2>
      {!playlists.length ? <p className="mute pad">{me ? 'You have no public playlists. Open a playlist, tap Share and switch it to Public.' : `${shown} has no public playlists yet.`}</p> : (
        <div className="cards">
          {playlists.map((p: any, i: number) => (
            <Link key={p.id} className="card" href={'/playlist/' + p.id} prefetch={false} style={{ ['--i' as any]: Math.min(i, 14) }}>
              <div className="art"><Cover p={p} size={56} big /></div>
              <b>{p.name}</b><span>{countOf(p.count)}{p.collabs ? ' \u00b7 Collab' : ''}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
