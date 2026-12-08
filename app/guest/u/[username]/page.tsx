import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { sql } from '@/lib/db';
import Logo from '@/components/Logo';
import { coverStyle, coverUrl, coverInitial, gradientFor } from '@/lib/cover';
import { buildPageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

async function load(name: string) {
  const u = (await sql`SELECT id,username,display_name,avatar FROM users WHERE lower(username)=${String(name).toLowerCase().slice(0, 40)}`)[0];
  if (!u) return null;
  const [c] = await sql`SELECT (SELECT COUNT(*)::int FROM follows WHERE following_id=${u.id}) AS followers,
    (SELECT COUNT(*)::int FROM follows WHERE follower_id=${u.id}) AS following`;
  const playlists = await sql`SELECT p.id,p.name,p.cover,
    (SELECT COUNT(*)::int FROM playlist_tracks t WHERE t.playlist_id=p.id) count
    FROM playlists p WHERE p.user_id=${u.id} AND p.is_public ORDER BY p.id DESC`;
  return { u, c, playlists };
}

export async function generateMetadata({ params }: any): Promise<Metadata> {
  const d = await load(decodeURIComponent(params.username)); if (!d) return { title: 'User not found' };
  const name = d.u.display_name || d.u.username;
  return buildPageMetadata({
    title: name,
    description: `@${d.u.username} on Vibe Hai · ${d.c.followers} followers · ${d.playlists.length} public playlists.`,
    path: `/u/${encodeURIComponent(d.u.username)}`,
  });
}

/* Logged-out view of a profile: name, counts and PUBLIC playlists. Following or playing asks for an account. */
export default async function GuestProfile({ params }: any) {
  const d = await load(decodeURIComponent(params.username)); if (!d) notFound();
  const { u, c, playlists } = d, shown = u.display_name || u.username;
  const next = encodeURIComponent('/u/' + u.username), signup = '/signup?next=' + next;
  return (
    <main className="sp">
      <header className="sp-bar"><Link href="/" aria-label="Vibe Hai home"><Logo kind="word" /></Link></header>
      <section className="g-prof">
        <span className={'pav' + (u.avatar ? ' img' : '')} style={{ width: 152, height: 152, fontSize: 64, ...(u.avatar ? { backgroundImage: `url("${u.avatar}")` } : { backgroundImage: gradientFor(u.username) }) }} aria-hidden="true">
          {!u.avatar && (shown[0] || '?').toUpperCase()}
        </span>
        <div className="sp-t">
          <span className="kicker">Profile</span>
          <h1 className="title">{shown}</h1>
          <p className="mute">@{u.username}</p>
          <p className="mute"><b>{c.followers}</b> {c.followers === 1 ? 'follower' : 'followers'} &middot; <b>{c.following}</b> following &middot; <b>{playlists.length}</b> public {playlists.length === 1 ? 'playlist' : 'playlists'}</p>
          <div className="sp-cta">
            <Link className="btn solid" href={signup}>Sign up to follow</Link>
            <Link className="btn" href={'/login?next=' + next}>Log in</Link>
          </div>
        </div>
      </section>
      {playlists.length ? (
        <ul className="g-grid">
          {playlists.map((p: any) => {
            const has = !!coverUrl(p);
            return (
              <li key={p.id}>
                <Link className="g-card" href={'/playlist/' + p.id}>
                  <span className={'sp-cover' + (has ? '' : ' gen')} style={coverStyle(p)} aria-hidden="true">{!has && <i className="ini">{coverInitial(p)}</i>}</span>
                  <span><b>{p.name}</b><span className="m">{p.count} {p.count === 1 ? 'song' : 'songs'}</span></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="mute sp-more">No public playlists yet.</p>}
      <footer className="sp-foot">Your music. Your queue. Your vibe. &copy; Vibe Hai 2026</footer>
    </main>
  );
}
