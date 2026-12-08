import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { sql } from '@/lib/db';
import Logo from '@/components/Logo';
import { coverStyle, coverUrl, coverInitial } from '@/lib/cover';
import { fmt, totalSecs } from '@/lib/types';
import { buildPageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

async function load(rawId: string) {
  const id = Number(rawId); if (!Number.isInteger(id)) return null;
  const p = (await sql`SELECT p.id,p.name,p.cover,u.username,u.display_name FROM playlists p JOIN users u ON u.id=p.user_id WHERE p.id=${id} AND p.is_public`)[0];
  if (!p) return null;
  let tracks: any[];
  try { tracks = await sql`SELECT video_id AS id,title,artist,thumb,duration FROM playlist_tracks WHERE playlist_id=${p.id} ORDER BY pos NULLS LAST, id`; }
  catch { tracks = await sql`SELECT video_id AS id,title,artist,thumb,duration FROM playlist_tracks WHERE playlist_id=${p.id} ORDER BY id`; }
  return { p, tracks };
}

export async function generateMetadata({ params }: any): Promise<Metadata> {
  const d = await load(params.id); if (!d) return { title: 'Playlist not found' };
  const by = d.p.display_name || d.p.username;
  return buildPageMetadata({
    title: d.p.name,
    description: `Playlist by ${by} \u00b7 ${d.tracks.length} songs on Vibe Hai`,
    path: `/playlist/${d.p.id}`,
  });
}

/* Logged-out view of a PUBLIC playlist: everything is readable, tapping a song asks for an account. */
export default async function GuestPlaylist({ params }: any) {
  const d = await load(params.id); if (!d) notFound();
  const { p, tracks } = d, by = p.display_name || p.username;
  const secs = tracks.reduce((a: number, t: any) => a + (t.duration || 0), 0), has = !!coverUrl({ ...p, tracks });
  const next = encodeURIComponent('/playlist/' + p.id), signup = '/signup?next=' + next;
  const shown = tracks.slice(0, 200);
  return (
    <main className="sp">
      <header className="sp-bar"><Link href="/" aria-label="Vibe Hai home"><Logo kind="word" /></Link></header>
      <section className="sp-hero">
        <span className={'sp-cover' + (has ? '' : ' gen')} style={coverStyle({ ...p, tracks })} role="img" aria-label={`${p.name} cover`}>{!has && <i className="ini">{coverInitial(p)}</i>}</span>
        <div className="sp-t">
          <span className="kicker">Public Playlist</span>
          <h1 className="title">{p.name}</h1>
          <p className="mute">By <Link href={'/u/' + encodeURIComponent(p.username)}><b>{by}</b></Link> &middot; {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}{secs ? ` \u00b7 ${totalSecs(secs)}` : ''}</p>
          <div className="sp-cta">
            <Link className="btn solid" href={signup}>Sign up to play</Link>
            <Link className="btn" href={'/login?next=' + next}>Log in</Link>
          </div>
        </div>
      </section>
      <p className="g-note">Create a free account to play these songs. <Link href={signup}>Sign up</Link></p>
      <ol className="sp-list g">
        {shown.map((t: any, i: number) => (
          <li key={i}>
            <Link href={signup}>
              <span className="n">{i + 1}</span>
              {t.thumb ? <img src={t.thumb} alt="" loading="lazy" width={44} height={44} /> : <span className="ph" />}
              <span className="info"><b>{t.title}</b><span>{t.artist}</span></span>
              <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
            </Link>
          </li>
        ))}
      </ol>
      {tracks.length > shown.length && <p className="mute sp-more">+ {tracks.length - shown.length} more songs. <Link href={signup}>Sign up</Link> to see them all.</p>}
      {!tracks.length && <p className="mute sp-more">This playlist is empty.</p>}
      <footer className="sp-foot">Your music. Your queue. Your vibe. &copy; Vibe Hai 2026</footer>
    </main>
  );
}
