import { NextRequest, NextResponse } from 'next/server';
import {
  clearAdminSessionCookie,
  extractClientIp,
  verifySameOriginMutation,
} from '@/lib/adminSecurity';
import {
  clearAuthCookies,
  getAuthenticatedUserFromRequest,
  recordSecurityAudit,
  revokeAuthSessionJti,
} from '@/lib/authServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: NextRequest) {
  if (!verifySameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Origem da requisição inválida (bloqueio CSRF).' },
      { status: 403 }
    );
  }

  const ip = extractClientIp(req);
  const userAgent = req.headers.get('user-agent') || 'unknown';
  const user = await getAuthenticatedUserFromRequest(req);

  if (user) {
    revokeAuthSessionJti(user.sessionJti, user.expiresAt);
    await recordSecurityAudit({
      userId: user.id,
      email: user.email,
      role: user.role,
      acao: 'LOGOUT',
      recurso: '/api/auth/logout',
      ip,
      userAgent,
    });
  }

  const res = NextResponse.json(
    { success: true, authenticated: false },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  clearAuthCookies(res);
  return clearAdminSessionCookie(res);
}
