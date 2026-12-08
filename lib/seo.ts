import type { Metadata } from 'next';

const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://vibehai.us.ci';

export const SITE_URL = rawSiteUrl.replace(/\/+$/, '');
export const SITE_NAME = 'Vibe Hai';
export const DEFAULT_TITLE = 'Vibe Hai — Free Music Player, Synced Lyrics & Playlists';
export const TITLE_TEMPLATE = '%s | Vibe Hai';
export const SITE_DESC =
  'Stream music free on Vibe Hai with live search, smart queues, synced lyrics, playlists, A-B loop playback, MP3 downloads, and your own Wrapped.';

export const SEO_KEYWORDS: string[] = [
  'Vibe Hai',
  'vibehai',
  'free music player',
  'online music streaming',
  'listen to music free',
  'web music player',
  'ad free music player',
  'synced lyrics player',
  'live song lyrics',
  'lyrics sync tool',
  'playlist maker',
  'custom music playlists',
  'collaborative playlists',
  'share music playlists',
  'Spotify playlist importer',
  'Exportify CSV import',
  'smart music queue',
  'autoplay similar songs',
  'A-B song loop',
  'loop section of song',
  'repeat song interval',
  'MP3 music downloader',
  'download song MP3',
  'Spotify Wrapped alternative',
  'music listening stats',
  'music user profiles',
  'Android music app APK',
  'PWA music app',
  'YouTube audio player',
  'dark mode music app',
];

export const OG_IMAGE = {
  url: '/og-image.jpg',
  width: 1200,
  height: 630,
  alt: DEFAULT_TITLE,
  type: 'image/jpeg',
};

export function buildPageMetadata({
  title,
  description = SITE_DESC,
  path,
  canonicalPath,
  noIndex = false,
}: {
  title: string;
  description?: string;
  path: string;
  canonicalPath?: string;
  noIndex?: boolean;
}): Metadata {
  const fullTitle = `${title} | ${SITE_NAME}`;
  return {
    title,
    description,
    alternates: { canonical: canonicalPath ?? path },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: 'website',
      url: path,
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [{ url: OG_IMAGE.url, alt: fullTitle }],
    },
  };
}
