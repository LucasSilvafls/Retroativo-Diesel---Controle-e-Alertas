import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp, verifySameOriginMutation } from '@/lib/adminSecurity';
import {
  attachPending2faCookie,
  createAndDispatchEmailOtp,
  fetchUserProfileById,
  getPending2faFromRequest,
  getSupabaseAdminClient,
  OTP_RESEND_COOLDOWN_MS,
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

  const pending = await getPending2faFromRequest(req);
  if (!pending) {
    return NextResponse.json(
      { success: false, error: 'Sessão de verificação expirada. Faça login novamente.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Serviço indisponível no servidor.' },
      { status: 503 }
    );
  }

  const { data: lastOtp } = await admin
    .from('auth_email_otps')
    .select('criado_em')
    .eq('user_id', pending.sub)
    .order('criado_em', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lastOtp?.criado_em) {
    const elapsedMs = Date.now() - new Date(lastOtp.criado_em).getTime();
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000));
      return NextResponse.json(
        {
          success: false,
          error: `Aguarde ${waitSec}s antes de solicitar um novo código.`,
        },
        { status: 429, headers: { 'Retry-After': String(waitSec) } }
      );
    }
  }

  const profile = await fetchUserProfileById(pending.sub);
  if (!profile || !profile.ativo) {
    return NextResponse.json(
      { success: false, error: 'Conta desativada ou não autorizada.' },
      { status: 403 }
    );
  }

  const ip = extractClientIp(req);
  const userAgent = req.headers.get('user-agent') || 'unknown';

  const dispatch = await createAndDispatchEmailOtp({
    userId: profile.id,
    email: profile.email,
    nome: profile.nome,
    ip,
    userAgent,
  });

  if (!dispatch.ok) {
    return NextResponse.json({ success: false, error: dispatch.error }, { status: dispatch.status });
  }

  const res = NextResponse.json(
    {
      success: true,
      maskedEmail: dispatch.maskedEmail,
      expiresInSeconds: dispatch.expiresInSeconds,
      message: 'Novo código enviado para o seu e-mail.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  return attachPending2faCookie(res, dispatch.pendingToken);
}
