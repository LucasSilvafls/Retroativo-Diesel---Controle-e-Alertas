import { NextRequest, NextResponse } from 'next/server';
import { checkActionCooldown, verifySameOriginMutation } from '@/lib/adminSecurity';
import {
  deliverAndLogAlert,
  fetchAlertsFromSupabase,
} from '@/lib/alertsServer';
import type { AlertType } from '@/lib/alertsTypes';
import { recordSecurityAudit, requireAuthSession } from '@/lib/authServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN', 'GESTOR'],
    resource: '/api/alerts/send',
  });
  if (!auth.ok) return auth.response;

  const cooldown = checkActionCooldown(`smtp-send:${auth.user.id}`, 5000);
  if (!cooldown.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Aguarde ${cooldown.retryAfterSeconds}s antes de realizar novo disparo SMTP.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(cooldown.retryAfterSeconds) },
      }
    );
  }

  const tipo: AlertType =
    body.tipo === 'GATILHO_CONTRATUAL' || body.tipo === 'RESUMO_ANP'
      ? body.tipo
      : 'TESTE_MANUAL';

  const contratoCodigo = String(body.contratoCodigo || '').trim().slice(0, 100);
  const cliente = String(body.cliente || 'Eldorado Brasil Celulose').trim().slice(0, 160);
  const pracaAnp = String(body.pracaAnp || 'Três Lagoas / MS').trim().slice(0, 80);
  const assunto = String(body.assunto || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 180);
  const mensagem = String(body.mensagem || '').trim().slice(0, 4000);
  const disparadoPor = `${auth.user.nome} (${auth.user.email})`.slice(0, 100);
  const details =
    body.details && typeof body.details === 'object' && !Array.isArray(body.details)
      ? (body.details as Record<string, unknown>)
      : {};

  await recordSecurityAudit({
    userId: auth.user.id,
    email: auth.user.email,
    role: auth.user.role,
    acao: 'SEND_ALERT',
    recurso: '/api/alerts/send',
    ip: auth.ip,
    userAgent: auth.userAgent,
    detalhes: { tipo, contratoCodigo, assunto },
  });

  if (!assunto) {
    return NextResponse.json(
      { success: false, error: 'Informe o assunto do alerta.' },
      { status: 400 }
    );
  }

  // Prevenção de Open Email Relay: valida estritamente contra destinatários ativos cadastrados no banco
  const dbState = await fetchAlertsFromSupabase();
  const allowedActiveEmails = new Set(
    dbState.recipients
      .filter((r) => r.ativo)
      .map((r) => r.email.trim().toLowerCase())
  );

  let targetEmails: string[] = [];
  if (Array.isArray(body.recipientEmails) && body.recipientEmails.length > 0) {
    const requestedEmails = Array.from(
      new Set(
        body.recipientEmails
          .map((e: unknown) => String(e || '').trim().toLowerCase())
          .filter((e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      )
    );

    if (dbState.tablesReady) {
      const unauthorized = requestedEmails.filter((e) => !allowedActiveEmails.has(e));
      if (unauthorized.length > 0) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Envio bloqueado: um ou mais e-mails informados não estão cadastrados e ativos na lista oficial de destinatários.',
          },
          { status: 403 }
        );
      }
      targetEmails = requestedEmails;
    } else {
      return NextResponse.json(
        {
          success: false,
          error:
            'Tabelas de destinatários não configuradas no banco de dados. Cadastre destinatários no Supabase antes de enviar.',
        },
        { status: 503 }
      );
    }
  } else {
    targetEmails = dbState.recipients
      .filter((r) => r.ativo && (tipo !== 'GATILHO_CONTRATUAL' || r.receber_gatilho))
      .map((r) => r.email.trim().toLowerCase());
  }

  targetEmails = Array.from(new Set(targetEmails));
  if (targetEmails.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Nenhum destinatário ativo autorizado selecionado para envio.' },
      { status: 400 }
    );
  }

  const delivery = await deliverAndLogAlert({
    tipo,
    contratoCodigo,
    cliente,
    pracaAnp,
    assunto,
    mensagem,
    disparadoPor,
    recipientEmails: targetEmails,
    details: { ...details, senderIp: auth.ip },
  });

  if (delivery.status === 'ERRO') {
    return NextResponse.json(
      {
        success: false,
        status: delivery.status,
        error: 'Falha ao enviar alerta via servidor SMTP.',
        supabaseTablesReady: delivery.supabaseTablesReady,
        log: delivery.log,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    success: true,
    status: delivery.status,
    simulated: delivery.status === 'SIMULADO_SEM_SMTP',
    supabaseTablesReady: delivery.supabaseTablesReady,
    log: delivery.log,
    message:
      delivery.status === 'ENVIADO'
        ? `Alerta enviado para ${targetEmails.length} destinatário(s) via SMTP.`
        : `Alerta registrado em modo simulação (${targetEmails.length} destinatário(s)). Configure SMTP_HOST/USER/PASS para envio real.`,
  });
}
