import { NextRequest, NextResponse } from 'next/server';
import {
  attachAdminSessionCookie,
  authorizeAdminApiRequest,
  checkPinRateLimit,
  clearAdminSessionCookie,
  extractAdminTokenFromRequest,
  extractClientIp,
  isAdminPinConfigured,
  issueAdminSessionToken,
  recordPinAttempt,
  revokeAdminSessionToken,
  verifyAdminPinValue,
  verifySameOriginMutation,
} from '@/lib/adminSecurity';
import { evaluateAndDispatchAnpAlerts } from '@/lib/alertsAutomation';
import {
  fetchAlertsFromSupabase,
  getSmtpConfig,
  getSupabaseServerConfig,
  isSupabaseTableMissing,
} from '@/lib/alertsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const smtp = getSmtpConfig();
  const sb = getSupabaseServerConfig();
  const pinConfigured = isAdminPinConfigured();
  const auth = authorizeAdminApiRequest(req);

  // Proteção LGPD (Art. 46): Não expor PII (nomes, e-mails, cargos, logs ou host SMTP) sem sessão autenticada
  if (!auth.authorized) {
    return NextResponse.json(
      {
        success: true,
        authenticated: false,
        supabaseConfigured: sb.configured,
        supabaseTablesReady: false,
        smtpConfigured: smtp.configured,
        smtpInfo: {},
        pinConfigured,
        recipients: [],
        history: [],
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const data = await fetchAlertsFromSupabase();

  return NextResponse.json(
    {
      success: true,
      authenticated: true,
      expiresAt: auth.expiresAt,
      supabaseConfigured: data.configured,
      supabaseTablesReady: data.tablesReady,
      smtpConfigured: smtp.configured,
      smtpInfo: smtp.configured
        ? { host: smtp.host, port: smtp.port, from: smtp.from }
        : {},
      pinConfigured,
      recipients: data.recipients,
      history: data.history,
      error: data.error,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Origem da requisição inválida (bloqueio CSRF).' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Payload JSON inválido.' },
      { status: 400 }
    );
  }

  const action = String(body.action || '');
  const bodyToken = typeof body.token === 'string' ? body.token : null;
  const pin = typeof body.pin === 'string' ? body.pin : null;
  const ip = extractClientIp(req);

  if (action === 'logout') {
    const activeToken = extractAdminTokenFromRequest(req, bodyToken);
    revokeAdminSessionToken(activeToken);
    const res = NextResponse.json({ success: true, authenticated: false });
    return clearAdminSessionCookie(res);
  }

  if (action === 'verify-pin') {
    if (!isAdminPinConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error:
            'PIN administrativo não configurado no servidor. Defina ALERT_ADMIN_PIN_HASH ou ALERT_ADMIN_PIN nas variáveis de ambiente.',
        },
        { status: 503 }
      );
    }

    const rateCheck = checkPinRateLimit(ip);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Muitas tentativas inválidas. Aguarde ${rateCheck.retryAfterSeconds}s antes de tentar novamente.`,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        }
      );
    }

    const pinValid = verifyAdminPinValue(pin);
    const attemptResult = recordPinAttempt(ip, pinValid);

    if (!pinValid) {
      if (attemptResult.locked) {
        return NextResponse.json(
          {
            success: false,
            error: `Sessão temporariamente bloqueada por excesso de tentativas. Aguarde ${attemptResult.retryAfterSeconds}s.`,
            retryAfterSeconds: attemptResult.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(attemptResult.retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: 'PIN administrativo incorreto.',
          remainingAttempts: attemptResult.remainingAttempts,
        },
        { status: 401 }
      );
    }

    const issued = issueAdminSessionToken();
    const res = NextResponse.json({
      success: true,
      authenticated: true,
      expiresAt: issued.expiresAt,
      pinConfigured: true,
    });
    return attachAdminSessionCookie(res, issued.token, issued.expiresAt);
  }

  const auth = authorizeAdminApiRequest(req, { bodyToken, allowDirectPin: pin });
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: 'Sessão bloqueada. Informe o PIN administrativo.' },
      { status: 401 }
    );
  }

  const sb = getSupabaseServerConfig();
  if (!sb.configured) {
    return NextResponse.json({
      success: true,
      supabaseTablesReady: false,
      localOnly: true,
    });
  }

  const headers = {
    apikey: sb.key,
    Authorization: `Bearer ${sb.key}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };

  if (action === 'add-recipient') {
    const nome = String(body.nome || '').trim().slice(0, 120);
    const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
    const cargo = String(body.cargo || '').trim().slice(0, 120) || null;
    const receber_gatilho = body.receber_gatilho !== false;
    const receber_resumo_semanal = Boolean(body.receber_resumo_semanal);

    if (!nome || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { success: false, error: 'Informe nome e um e-mail válido.' },
        { status: 400 }
      );
    }

    const resp = await fetch(`${sb.url}/rest/v1/alertas_destinatarios`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        nome,
        email,
        cargo,
        receber_gatilho,
        receber_resumo_semanal,
        ativo: true,
      }),
    });

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      if (isSupabaseTableMissing(resp.status, txt)) {
        return NextResponse.json({
          success: true,
          supabaseTablesReady: false,
          localOnly: true,
        });
      }
      if (txt.includes('23505') || txt.toLowerCase().includes('duplicate')) {
        return NextResponse.json(
          { success: false, error: 'Este e-mail já está cadastrado na lista.' },
          { status: 409 }
        );
      }
      console.error(`[api/alerts] Falha ao inserir destinatário (HTTP ${resp.status}):`, txt.slice(0, 200));
      return NextResponse.json(
        { success: false, error: 'Erro interno ao salvar destinatário no banco de dados.' },
        { status: 502 }
      );
    }

    const rows = await resp.json().catch(() => []);
    return NextResponse.json({
      success: true,
      supabaseTablesReady: true,
      recipient: Array.isArray(rows) ? rows[0] : rows,
    });
  }

  if (action === 'toggle-recipient') {
    const id = String(body.id || '').trim();
    if (!id || id.length > 80) {
      return NextResponse.json({ success: false, error: 'ID obrigatório.' }, { status: 400 });
    }
    const patch: Record<string, unknown> = {};
    if (typeof body.ativo === 'boolean') patch.ativo = body.ativo;
    if (typeof body.receber_gatilho === 'boolean') patch.receber_gatilho = body.receber_gatilho;
    if (typeof body.receber_resumo_semanal === 'boolean') {
      patch.receber_resumo_semanal = body.receber_resumo_semanal;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum campo válido informado para atualização.' },
        { status: 400 }
      );
    }

    const resp = await fetch(
      `${sb.url}/rest/v1/alertas_destinatarios?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      }
    );

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      if (isSupabaseTableMissing(resp.status, txt)) {
        return NextResponse.json({ success: true, supabaseTablesReady: false, localOnly: true });
      }
      console.error(`[api/alerts] Falha ao atualizar destinatário (HTTP ${resp.status}):`, txt.slice(0, 200));
      return NextResponse.json(
        { success: false, error: 'Erro interno ao atualizar destinatário no banco de dados.' },
        { status: 502 }
      );
    }

    const rows = await resp.json().catch(() => []);
    return NextResponse.json({
      success: true,
      supabaseTablesReady: true,
      recipient: Array.isArray(rows) ? rows[0] : rows,
    });
  }

  if (action === 'delete-recipient') {
    const id = String(body.id || '').trim();
    if (!id || id.length > 80) {
      return NextResponse.json({ success: false, error: 'ID obrigatório.' }, { status: 400 });
    }
    const resp = await fetch(
      `${sb.url}/rest/v1/alertas_destinatarios?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers,
      }
    );

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      if (isSupabaseTableMissing(resp.status, txt)) {
        return NextResponse.json({ success: true, supabaseTablesReady: false, localOnly: true });
      }
      console.error(`[api/alerts] Falha ao remover destinatário (HTTP ${resp.status}):`, txt.slice(0, 200));
      return NextResponse.json(
        { success: false, error: 'Erro interno ao remover destinatário no banco de dados.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true, supabaseTablesReady: true });
  }

  if (action === 'run-auto-check') {
    const summary = await evaluateAndDispatchAnpAlerts({
      sourceLabel: 'Avaliação Automática (Painel)',
    });
    return NextResponse.json({
      success: true,
      summary,
    });
  }

  return NextResponse.json(
    { success: false, error: 'Ação desconhecida.' },
    { status: 400 }
  );
}
