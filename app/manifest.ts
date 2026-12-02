import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Vibe Hai',
    short_name: 'Vibe Hai',
    description: 'Your music. Your queue. Your vibe.',
    start_url: '/',
    display: 'standalone',
    background_color: '#07070A',
    theme_color: '#07070A',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
