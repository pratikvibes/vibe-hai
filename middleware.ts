import { NextResponse, type NextRequest } from 'next/server';

/* Presence check only: the real validation stays in /api/auth/me. */
const OPEN = ['/login', '/signup', '/about', '/download', '/privacy', '/terms'];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const has = !!req.cookies.get('vh_session')?.value;
  const open = OPEN.includes(pathname) || pathname.startsWith('/p/'); // /p/<slug> = public playlist share links
  if (!has && !open) {
    const url = req.nextUrl.clone();
    url.pathname = '/login'; url.search = '?next=' + encodeURIComponent(pathname + search);
    return NextResponse.redirect(url, 307);
  }
  if (has && (pathname === '/login' || pathname === '/signup')) {
    const url = req.nextUrl.clone(); url.pathname = '/'; url.search = '';
    return NextResponse.redirect(url, 307);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next|.*\\..*).*)'],
};
