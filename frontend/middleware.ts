import { NextResponse, type NextRequest } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  verifySessionTokenEdge,
} from '@/lib/adminSessionEdge';

export const config = {
  matcher: ['/admin/:path*'],
};

function sanitizeAdminNextPath(nextPath: string | null): string {
  if (!nextPath || /[\x00-\x1f\x7f\\]/.test(nextPath)) {
    return '/admin/tracking';
  }

  const trimmed = nextPath.trim();
  if (
    !trimmed ||
    trimmed.startsWith('//') ||
    !trimmed.startsWith('/admin') ||
    trimmed.includes('..')
  ) {
    return '/admin/tracking';
  }

  if (trimmed.length > 6 && trimmed[6] !== '/' && trimmed[6] !== '?') {
    return '/admin/tracking';
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (
      parsed.origin !== 'http://localhost' ||
      (parsed.pathname !== '/admin' && !parsed.pathname.startsWith('/admin/')) ||
      parsed.pathname.includes('..')
    ) {
      return '/admin/tracking';
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/admin/tracking';
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const sessionToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const isAuthenticated = await verifySessionTokenEdge(
    sessionToken,
    process.env.ADMIN_SECRET
  );

  if (pathname === '/admin/login') {
    if (isAuthenticated) {
      const target = sanitizeAdminNextPath(req.nextUrl.searchParams.get('next'));
      return NextResponse.redirect(new URL(target, req.url));
    }
    return NextResponse.next();
  }

  if (!isAuthenticated) {
    const loginUrl = new URL('/admin/login', req.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (req.nextUrl.searchParams.has('secret')) {
    const cleanUrl = req.nextUrl.clone();
    cleanUrl.searchParams.delete('secret');
    return NextResponse.redirect(cleanUrl);
  }

  return NextResponse.next();
}
