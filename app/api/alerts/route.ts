import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginMutation } from '@/lib/adminSecurity';
import { evaluateAndDispatchAnpAlerts } from '@/lib/alertsAutomation';
import {
  fetchAlertsFromSupabase,
  getSmtpConfig,
  getSupabaseServerConfig,
  isSupabaseTableMissing,
} from '@/lib/alertsServer';
import { recordSecurityAudit, requireAuthSession } from '@/lib/authServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireAuthSession(req, { resource: '/api/alerts' });
  if (!auth.ok) return auth.response;

  const smtp = getSmtpConfig();
  const sb = getSupabaseServerConfig();

  // Perfil AUDITOR não visualiza PII de destinatários, histórico de alertas nem host SMTP
  if (auth.user.role === 'AUDITOR') {
    return NextResponse.json(
      {
        success: true,
        authenticated: true,
        restricted: true,
        role: auth.user.role,
        supabaseConfigured: sb.configured,
        supabaseTablesReady: false,
        smtpConfigured: smtp.configured,
        smtpInfo: {},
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
      restricted: false,
      role: auth.user.role,
      expiresAt: auth.user.expiresAt,
      supabaseConfigured: data.configured,
      supabaseTablesReady: data.tablesReady,
      smtpConfigured: smtp.configured,
      smtpInfo: smtp.configured
        ? { host: smtp.host, port: smtp.port, from: smtp.from }
        : {},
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

  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN', 'GESTOR'],
    resource: '/api/alerts',
  });
  if (!auth.ok) return auth.response;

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
    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'ALERT_RECIPIENT_ADD',
      recurso: '/api/alerts',
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: { recipientEmail: email },
    });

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
    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'ALERT_RECIPIENT_UPDATE',
      recurso: `/api/alerts/${id}`,
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: patch,
    });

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

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'ALERT_RECIPIENT_DELETE',
      recurso: `/api/alerts/${id}`,
      ip: auth.ip,
      userAgent: auth.userAgent,
    });

    return NextResponse.json({ success: true, supabaseTablesReady: true });
  }

  if (action === 'run-auto-check') {
    const summary = await evaluateAndDispatchAnpAlerts({
      sourceLabel: `Avaliação Automática (${auth.user.email})`,
    });
    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'ALERT_AUTO_CHECK',
      recurso: '/api/alerts',
      ip: auth.ip,
      userAgent: auth.userAgent,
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
