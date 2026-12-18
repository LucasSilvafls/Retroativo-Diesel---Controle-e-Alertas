import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp, verifySameOriginMutation } from '@/lib/adminSecurity';
import {
  attachPending2faCookie,
  checkLoginRateLimit,
  createAndDispatchEmailOtp,
  fetchUserProfileById,
  getSupabaseAnonAuthClient,
  recordLoginAttempt,
  recordSecurityAudit,
} from '@/lib/authServer';
import { isAuthSecretConfigured } from '@/lib/sessionCrypto';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: NextRequest) {
  if (!verifySameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Origem da requisição inválida (bloqueio CSRF).' },
      { status: 403 }
    );
  }

  if (!isAuthSecretConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error:
          'Segredo de sessão não configurado no servidor. Defina AUTH_SESSION_SECRET ou ADMIN_SESSION_SECRET.',
      },
      { status: 503 }
    );
  }

  const supabaseAuth = getSupabaseAnonAuthClient();
  if (!supabaseAuth) {
    return NextResponse.json(
      {
        success: false,
        error: 'Supabase Auth não configurado no servidor.',
      },
      { status: 503 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const ip = extractClientIp(req);
  const userAgent = req.headers.get('user-agent') || 'unknown';

  if (!email || !email.includes('@') || !password) {
    return NextResponse.json(
      { success: false, error: 'Informe e-mail e senha válidos.' },
      { status: 400 }
    );
  }

  const ipRate = checkLoginRateLimit(`ip:${ip}`);
  const emailRate = checkLoginRateLimit(`email:${email}`);
  if (!ipRate.allowed || !emailRate.allowed) {
    const retryAfter = Math.max(ipRate.retryAfterSec ?? 0, emailRate.retryAfterSec ?? 0);
    await recordSecurityAudit({
      email,
      acao: 'LOGIN_BLOQUEADO_RATE_LIMIT',
      recurso: '/api/auth/login',
      ip,
      userAgent,
      detalhes: { retryAfter },
    });
    return NextResponse.json(
      {
        success: false,
        error: `Muitas tentativas de acesso. Tente novamente em ${retryAfter}s.`,
      },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    );
  }

  const { data: signInData, error: signInError } = await supabaseAuth.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError || !signInData?.user) {
    recordLoginAttempt(`ip:${ip}`, false);
    recordLoginAttempt(`email:${email}`, false);
    await recordSecurityAudit({
      email,
      acao: 'LOGIN_SENHA_FALHA',
      recurso: '/api/auth/login',
      ip,
      userAgent,
      detalhes: { reason: 'invalid_credentials' },
    });
    return NextResponse.json(
      { success: false, error: 'E-mail ou senha inválidos.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const profile = await fetchUserProfileById(signInData.user.id);
  if (!profile || !profile.ativo) {
    recordLoginAttempt(`ip:${ip}`, false);
    recordLoginAttempt(`email:${email}`, false);
    await recordSecurityAudit({
      userId: signInData.user.id,
      email,
      role: profile?.perfil ?? 'BLOQUEADO',
      acao: 'LOGIN_CONTA_INATIVA',
      recurso: '/api/auth/login',
      ip,
      userAgent,
    });
    return NextResponse.json(
      {
        success: false,
        error: 'Conta desativada ou não autorizada. Contate o Administrador.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  recordLoginAttempt(`ip:${ip}`, true);
  recordLoginAttempt(`email:${email}`, true);

  await recordSecurityAudit({
    userId: profile.id,
    email: profile.email,
    role: profile.perfil,
    acao: 'LOGIN_SENHA_OK',
    recurso: '/api/auth/login',
    ip,
    userAgent,
  });

  const otpDispatch = await createAndDispatchEmailOtp({
    userId: profile.id,
    email: profile.email,
    nome: profile.nome,
    ip,
    userAgent,
  });

  if (!otpDispatch.ok) {
    return NextResponse.json(
      { success: false, error: otpDispatch.error },
      { status: otpDispatch.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const res = NextResponse.json(
    {
      success: true,
      step: 'otp',
      maskedEmail: otpDispatch.maskedEmail,
      expiresInSeconds: otpDispatch.expiresInSeconds,
      message: 'Código de verificação enviado para o seu e-mail cadastrado.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  return attachPending2faCookie(res, otpDispatch.pendingToken);
}
