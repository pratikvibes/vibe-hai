import { NextResponse, type NextRequest } from 'next/server';

/* Presence check only: the real validation stays in /api/auth/me. */
const OPEN = ['/login', '/signup', '/about', '/download', '/privacy', '/terms', '/help', '/contact'];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const has = !!req.cookies.get('vh_session')?.value;
  const open = OPEN.includes(pathname) || pathname.startsWith('/p/'); // /p/<slug> = public playlist share links
  // logged out: a profile (/u/name) or a playlist (/playlist/123) opens as a read-only guest page (same address); playing asks for sign up
  if (!has) {
    const pl = pathname.match(/^\/playlist\/(\d+)\/?$/), us = pathname.match(/^\/u\/([^/]+)\/?$/);
    if (pl || us) {
      const url = req.nextUrl.clone(); url.pathname = pl ? `/guest/playlist/${pl[1]}` : `/guest/u/${us![1]}`;
      return NextResponse.rewrite(url);
    }
  }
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
