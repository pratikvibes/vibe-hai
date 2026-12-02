import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const PUBLIC = new Set(['/login', '/signup', '/about', '/privacy', '/terms']);

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = Boolean(req.cookies.get('vh_session')?.value);

  if (!hasSession && !PUBLIC.has(pathname)) {
    const loginUrl = new URL('/login', req.url);
    const dest = pathname + (search || '');
    if (dest && dest.startsWith('/') && !dest.startsWith('//')) {
      loginUrl.searchParams.set('next', dest);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (hasSession && (pathname === '/login' || pathname === '/signup')) {
    return NextResponse.redirect(new URL('/', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|icon\\.svg|apple-icon\\.png|icon-192\\.png|icon-512\\.png|logo-icon\\.png|logo-mark\\.png|logo-wordmark\\.png).*)',
  ],
};
