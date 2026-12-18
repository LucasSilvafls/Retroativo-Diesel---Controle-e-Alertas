import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp, verifySameOriginMutation } from '@/lib/adminSecurity';
import {
  attachVerifiedSessionCookie,
  clearPending2faCookie,
  fetchUserProfileById,
  finalize2faSession,
  getPending2faFromRequest,
  getSupabaseAdminClient,
  recordSecurityAudit,
  verifyOtpHashConstantTime,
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

  const pending = await getPending2faFromRequest(req);
  if (!pending) {
    return NextResponse.json(
      {
        success: false,
        error: 'Etapa de verificação expirada. Faça login novamente com e-mail e senha.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const code = String(body.code || '').replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json(
      { success: false, error: 'Digite o código numérico de 6 dígitos enviado ao seu e-mail.' },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Serviço de verificação indisponível no servidor.' },
      { status: 503 }
    );
  }

  const { data: otpRow, error: otpErr } = await admin
    .from('auth_email_otps')
    .select('id, user_id, email, code_hash, expires_at, attempts, max_attempts, used_at')
    .eq('id', pending.otpId)
    .eq('user_id', pending.sub)
    .maybeSingle();

  if (otpErr || !otpRow) {
    return NextResponse.json(
      { success: false, error: 'Desafio de verificação não encontrado. Faça login novamente.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (otpRow.used_at) {
    const res = NextResponse.json(
      { success: false, error: 'Este código já foi utilizado ou substituído. Solicite um novo código.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
    return clearPending2faCookie(res);
  }

  if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
    await admin
      .from('auth_email_otps')
      .update({ used_at: new Date().toISOString() })
      .eq('id', otpRow.id);

    await recordSecurityAudit({
      userId: pending.sub,
      email: pending.email,
      acao: 'OTP_EXPIRADO',
      recurso: '/api/auth/verify-otp',
      ip,
      userAgent,
      detalhes: { otpId: otpRow.id },
    });

    return NextResponse.json(
      { success: false, error: 'Código expirado. Clique em "Reenviar código" para gerar um novo.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (otpRow.attempts >= otpRow.max_attempts) {
    await admin
      .from('auth_email_otps')
      .update({ used_at: new Date().toISOString() })
      .eq('id', otpRow.id);

    const res = NextResponse.json(
      {
        success: false,
        error: 'Número máximo de tentativas excedido. Faça login novamente para gerar um novo código.',
      },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
    return clearPending2faCookie(res);
  }

  const isMatch = verifyOtpHashConstantTime(code, otpRow.user_id, otpRow.code_hash);
  if (!isMatch) {
    const nextAttempts = otpRow.attempts + 1;
    const exhausted = nextAttempts >= otpRow.max_attempts;
    await admin
      .from('auth_email_otps')
      .update({
        attempts: nextAttempts,
        ...(exhausted ? { used_at: new Date().toISOString() } : {}),
      })
      .eq('id', otpRow.id);

    await recordSecurityAudit({
      userId: pending.sub,
      email: pending.email,
      acao: 'OTP_FALHA',
      recurso: '/api/auth/verify-otp',
      ip,
      userAgent,
      detalhes: { otpId: otpRow.id, attempts: nextAttempts, maxAttempts: otpRow.max_attempts },
    });

    const remaining = Math.max(0, otpRow.max_attempts - nextAttempts);
    const res = NextResponse.json(
      {
        success: false,
        error: exhausted
          ? 'Código inválido. Limite de tentativas atingido; faça login novamente.'
          : `Código incorreto. Restam ${remaining} tentativa(s).`,
      },
      { status: exhausted ? 429 : 401, headers: { 'Cache-Control': 'no-store' } }
    );
    return exhausted ? clearPending2faCookie(res) : res;
  }

  // Consumo atômico (proteção contra replay concorrente)
  const { data: consumed, error: consumeErr } = await admin
    .from('auth_email_otps')
    .update({ used_at: new Date().toISOString() })
    .eq('id', otpRow.id)
    .is('used_at', null)
    .select('id')
    .maybeSingle();

  if (consumeErr || !consumed) {
    return NextResponse.json(
      { success: false, error: 'Este código já foi consumido. Faça login novamente.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const profile = await fetchUserProfileById(pending.sub);
  if (!profile || !profile.ativo) {
    const res = NextResponse.json(
      { success: false, error: 'Conta desativada ou não autorizada.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
    return clearPending2faCookie(res);
  }

  const { token, expiresAt } = await finalize2faSession({
    user: profile,
    ip,
    userAgent,
    otpId: otpRow.id,
  });

  const res = NextResponse.json(
    {
      success: true,
      authenticated: true,
      expiresAt,
      user: {
        id: profile.id,
        email: profile.email,
        nome: profile.nome,
        cargo: profile.cargo ?? null,
        role: profile.perfil,
        canExport: profile.perfil === 'AUDITOR' ? false : profile.pode_exportar,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );

  clearPending2faCookie(res);
  return attachVerifiedSessionCookie(res, token);
}
