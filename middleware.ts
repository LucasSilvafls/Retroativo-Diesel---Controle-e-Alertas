import { NextRequest, NextResponse } from 'next/server';
import { AUTH_SESSION_COOKIE, verifyVerifiedSessionToken } from '@/lib/sessionCrypto';

const PUBLIC_API_PREFIXES = [
  '/api/auth/login',
  '/api/auth/verify-otp',
  '/api/auth/resend-otp',
  '/api/auth/logout',
  '/api/cron/anp-sync',
];

function isPublicPath(pathname: string): boolean {
  if (pathname === '/login') return true;
  return PUBLIC_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const sessionToken = req.cookies.get(AUTH_SESSION_COOKIE)?.value || null;
  const session = await verifyVerifiedSessionToken(sessionToken);

  if (pathname === '/login') {
    if (session) {
      return NextResponse.redirect(new URL('/', req.url));
    }
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // Fail-closed: bloqueia 100% das telas e APIs sem sessão 2FA válida
  if (!session) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {
          success: false,
          error: 'Autenticação obrigatória. Faça login e confirme o código enviado por e-mail.',
        },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const loginUrl = new URL('/login', req.url);
    const nextPath = `${pathname}${search}`;
    if (nextPath && nextPath !== '/' && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
      loginUrl.searchParams.set('next', nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Restrição de área administrativa na borda
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin')) {
    if (session.role !== 'ADMIN') {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json(
          { success: false, error: 'Acesso restrito a administradores.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      return NextResponse.redirect(new URL('/', req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)',
  ],
};
