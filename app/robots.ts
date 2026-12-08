import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/login', '/signup', '/about', '/help', '/contact', '/download', '/privacy', '/terms', '/p/'],
        disallow: ['/api/', '/settings', '/more', '/now-playing', '/queue', '/liked', '/library', '/wrapped', '/import'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
