import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { sql } from '@/lib/db';
import { getUserId } from '@/lib/auth';
import Logo from '@/components/Logo';
import '../../guest/guest.css';
import { coverStyle, coverUrl, coverInitial } from '@/lib/cover';
import { fmt, totalSecs } from '@/lib/types';
import { buildPageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

async function load(slug: string) {
  const p = (await sql`SELECT p.id,p.name,p.cover,u.username,u.display_name FROM playlists p JOIN users u ON u.id=p.user_id WHERE p.slug=${slug.slice(0, 20)} AND p.is_public`)[0];
  if (!p) return null;
  const tracks = await sql`SELECT video_id AS id,title,artist,thumb,duration FROM playlist_tracks WHERE playlist_id=${p.id} ORDER BY id`;
  return { p, tracks };
}

export async function generateMetadata({ params }: any): Promise<Metadata> {
  const d = await load(params.slug); if (!d) return { title: 'Playlist not found' };
  const by = d.p.display_name || d.p.username, desc = `Playlist by ${by} \u00b7 ${d.tracks.length} songs on Vibe Hai`;
  return buildPageMetadata({
    title: d.p.name,
    description: desc,
    path: `/p/${encodeURIComponent(params.slug)}`,
  });
}

/* Public share page: readable without an account. Playing happens inside the app. */
export default async function SharedPlaylist({ params }: any) {
  const d = await load(params.slug); if (!d) notFound();
  const { p, tracks } = d, uid = await getUserId();
  const secs = tracks.reduce((a: number, t: any) => a + (t.duration || 0), 0), by = p.display_name || p.username;
  const shown = tracks.slice(0, 100), has = !!coverUrl({ ...p, tracks });
  const next = encodeURIComponent('/playlist/' + p.id);
  return (
    <main className="sp">
      <header className="sp-bar"><Link href="/" aria-label="Vibe Hai home"><Logo kind="word" /></Link></header>
      <section className="sp-hero">
        <span className={'sp-cover' + (has ? '' : ' gen')} style={coverStyle({ ...p, tracks })} role="img" aria-label={`${p.name} cover`}>{!has && <i className="ini">{coverInitial(p)}</i>}</span>
        <div className="sp-t">
          <span className="kicker">Public Playlist</span>
          <h1 className="title">{p.name}</h1>
          <p className="mute">By <b>{by}</b> &middot; {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}{secs ? ` \u00b7 ${totalSecs(secs)}` : ''}</p>
          <div className="sp-cta">
            {uid ? <Link className="btn solid" href={'/playlist/' + p.id}>Open in Vibe Hai</Link> : <>
              <Link className="btn solid" href={'/login?next=' + next}>Log in to play</Link>
              <Link className="btn" href={'/signup?next=' + next}>Create account</Link></>}
          </div>
        </div>
      </section>
      <ol className="sp-list g">
        {shown.map((t: any, i: number) => (
          <li key={i}>
            <Link href={uid ? '/playlist/' + p.id : '/signup?next=' + next}>
              <span className="n">{i + 1}</span>
              {t.thumb ? <img src={t.thumb} alt="" loading="lazy" width={44} height={44} /> : <span className="ph" />}
              <span className="info"><b>{t.title}</b><span>{t.artist}</span></span>
              <span className="dur">{t.duration ? fmt(t.duration) : ''}</span>
            </Link>
          </li>
        ))}
      </ol>
      {tracks.length > shown.length && <p className="mute sp-more">+ {tracks.length - shown.length} more songs in the app</p>}
      {!tracks.length && <p className="mute sp-more">This playlist is empty.</p>}
      <footer className="sp-foot">Your music. Your queue. Your vibe. &copy; Vibe Hai 2026</footer>
    </main>
  );
}
