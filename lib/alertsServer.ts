import nodemailer from 'nodemailer';
import {
  isAdminPinConfigured,
  issueAdminSessionToken,
  verifyAdminPinValue,
  verifyAdminSessionToken,
} from './adminSecurity';
import type { AlertDeliveryStatus, AlertLogEntry, AlertRecipient, AlertType } from './alertsTypes';

export { isAdminPinConfigured };

export interface SupabaseServerConfig {
  url: string;
  key: string;
  configured: boolean;
}

export function getSupabaseServerConfig(): SupabaseServerConfig {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const configured = Boolean(url && key && !url.includes('placeholder'));
  return { url, key, configured };
}

export function isSupabaseTableMissing(status: number, bodyText: string): boolean {
  if (status === 404) return true;
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('pgrst205') ||
    lower.includes('42p01') ||
    lower.includes('does not exist') ||
    lower.includes('could not find the table')
  );
}

export function verifyAdminPin(pin?: string | null): boolean {
  return verifyAdminPinValue(pin);
}

export function issueAdminToken(): { token: string; expiresAt: number } {
  const issued = issueAdminSessionToken();
  return { token: issued.token, expiresAt: issued.expiresAt };
}

export function verifyAdminToken(token?: string | null): boolean {
  return verifyAdminSessionToken(token).valid;
}

export function authorizeAdminRequest(pin?: string | null, token?: string | null): boolean {
  return verifyAdminToken(token) || verifyAdminPin(pin);
}

export interface SmtpConfig {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

function stripOuterQuotes(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getSmtpConfig(): SmtpConfig {
  const host = stripOuterQuotes(process.env.SMTP_HOST);
  const port = Number(stripOuterQuotes(process.env.SMTP_PORT) || '587') || 587;
  const secureRaw = stripOuterQuotes(process.env.SMTP_SECURE).toLowerCase();
  const secure = secureRaw === 'true' || port === 465;
  const user = stripOuterQuotes(process.env.SMTP_USER);
  const pass = stripOuterQuotes(process.env.SMTP_PASS);
  const rawFrom = stripOuterQuotes(process.env.SMTP_FROM);

  let from = rawFrom || (user ? `Casagrande Gestão Contratual <${user}>` : '');
  // Se estiver usando Gmail SMTP, garante alinhamento SPF/DKIM com o remetente autenticado
  // preservando o nome de exibição configurado em SMTP_FROM (evita rejeição/quarentena por From inválido)
  if (user && host.toLowerCase().includes('gmail.com')) {
    const emailInFrom = rawFrom.match(/<([^>]+)>/)?.[1]?.trim().toLowerCase() || '';
    if (!emailInFrom || emailInFrom !== user.toLowerCase()) {
      const displayName = rawFrom
        .replace(/<[^>]*>/g, '')
        .replace(/["\r\n]+/g, ' ')
        .trim();
      from = `${displayName || 'Casagrande Gestão Contratual'} <${user}>`;
    }
  }

  return {
    configured: Boolean(host && user && pass),
    host,
    port,
    secure,
    user,
    pass,
    from,
  };
}

export async function fetchAlertsFromSupabase(historyLimit = 50): Promise<{
  configured: boolean;
  tablesReady: boolean;
  recipients: AlertRecipient[];
  history: AlertLogEntry[];
  error?: string;
}> {
  const sb = getSupabaseServerConfig();
  if (!sb.configured) {
    return {
      configured: false,
      tablesReady: false,
      recipients: [],
      history: [],
    };
  }

  const headers = {
    apikey: sb.key,
    Authorization: `Bearer ${sb.key}`,
  };

  try {
    const [recResp, histResp] = await Promise.all([
      fetch(`${sb.url}/rest/v1/alertas_destinatarios?select=*&order=criado_em.desc`, {
        method: 'GET',
        headers,
        cache: 'no-store',
      }),
      fetch(`${sb.url}/rest/v1/alertas_historico?select=*&order=criado_em.desc&limit=${historyLimit}`, {
        method: 'GET',
        headers,
        cache: 'no-store',
      }),
    ]);

    if (!recResp.ok) {
      const txt = await recResp.text().catch(() => '');
      if (isSupabaseTableMissing(recResp.status, txt)) {
        return {
          configured: true,
          tablesReady: false,
          recipients: [],
          history: [],
        };
      }
      console.error(`[alertsServer] Falha HTTP ${recResp.status} em alertas_destinatarios:`, txt.slice(0, 180));
      return {
        configured: true,
        tablesReady: true,
        recipients: [],
        history: [],
        error: 'Falha ao consultar destinatários de alerta no banco de dados.',
      };
    }

    if (!histResp.ok) {
      const txt = await histResp.text().catch(() => '');
      if (isSupabaseTableMissing(histResp.status, txt)) {
        return {
          configured: true,
          tablesReady: false,
          recipients: [],
          history: [],
        };
      }
    }

    const recipients = ((await recResp.json().catch(() => [])) as AlertRecipient[]) || [];
    const history = histResp.ok
      ? (((await histResp.json().catch(() => [])) as AlertLogEntry[]) || [])
      : [];

    return {
      configured: true,
      tablesReady: true,
      recipients: Array.isArray(recipients) ? recipients : [],
      history: Array.isArray(history) ? history : [],
    };
  } catch (err: unknown) {
    return {
      configured: true,
      tablesReady: false,
      recipients: [],
      history: [],
      error: err instanceof Error ? err.message : 'Erro ao consultar Supabase',
    };
  }
}

export async function insertAlertLogToSupabase(entry: {
  tipo: AlertType;
  contrato_codigo?: string;
  praca_anp?: string;
  assunto: string;
  destinatarios: string[];
  status: AlertDeliveryStatus;
  mensagem_erro?: string | null;
  detalhes?: Record<string, unknown>;
  disparado_por?: string;
}): Promise<{ saved: boolean; tablesReady: boolean; row?: AlertLogEntry }> {
  const sb = getSupabaseServerConfig();
  if (!sb.configured) {
    return { saved: false, tablesReady: false };
  }

  const payload = {
    tipo: entry.tipo,
    contrato_codigo: entry.contrato_codigo || null,
    praca_anp: entry.praca_anp || null,
    assunto: entry.assunto,
    destinatarios: entry.destinatarios,
    total_destinatarios: entry.destinatarios.length,
    status: entry.status,
    mensagem_erro: entry.mensagem_erro || null,
    detalhes: entry.detalhes || {},
    disparado_por: entry.disparado_por || 'Painel Web',
  };

  try {
    const resp = await fetch(`${sb.url}/rest/v1/alertas_historico`, {
      method: 'POST',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return {
        saved: false,
        tablesReady: !isSupabaseTableMissing(resp.status, txt),
      };
    }

    const rows = (await resp.json().catch(() => [])) as AlertLogEntry[];
    return {
      saved: true,
      tablesReady: true,
      row: Array.isArray(rows) ? rows[0] : undefined,
    };
  } catch {
    return { saved: false, tablesReady: false };
  }
}

export async function sendEmailViaSmtp(params: {
  to: string[];
  subject: string;
  text: string;
  html: string;
}): Promise<{ sent: boolean; messageId?: string; error?: string }> {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return { sent: false, error: 'SMTP não configurado no servidor.' };
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  const cleanSubject = params.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 180);

  try {
    const info = await transporter.sendMail({
      from: smtp.from,
      to: params.to.join(', '),
      subject: cleanSubject,
      text: params.text,
      html: params.html,
    });
    return { sent: true, messageId: info.messageId };
  } catch (err: unknown) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Falha ao enviar via SMTP',
    };
  }
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const LGPD_EMAIL_GOVERNANCE_NOTE =
  'Governança e Privacidade (LGPD — Lei nº 13.709/2018): comunicado corporativo enviado estritamente para monitoramento e gestão contratual B2B. Para atualizar preferências, solicitar descadastramento (opt-out) ou eliminação dos seus dados de contato, solicite à Gestão Contratual ou desative seu e-mail no painel administrativo.';

export function buildAlertEmailHtml(params: {
  assunto: string;
  cliente: string;
  contratoCodigo?: string;
  pracaAnp: string;
  mensagem: string;
  disparadoPor: string;
}): string {
  const safeText =
    params.mensagem ||
    `Boletim automático de monitoramento Diesel S-10 (${params.pracaAnp}) — Contrato ${params.contratoCodigo || 'N/A'} (${params.cliente}).`;

  return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #111614; max-width: 620px; margin: 0 auto; border: 1px solid #e3e8e5; border-radius: 12px; overflow: hidden;">
      <div style="background: #111614; color: #ffffff; padding: 18px 24px;">
        <div style="font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #7ee0a8;">Casagrande Gestão Contratual</div>
        <div style="font-size: 18px; font-weight: 700; margin-top: 4px;">${escapeHtml(params.assunto)}</div>
      </div>
      <div style="padding: 20px 24px; background: #ffffff; line-height: 1.55; font-size: 14px;">
        <p style="margin: 0 0 12px;"><strong>Cliente:</strong> ${escapeHtml(params.cliente)}<br/>
        <strong>Contrato:</strong> ${escapeHtml(params.contratoCodigo || '—')}<br/>
        <strong>Praça ANP:</strong> ${escapeHtml(params.pracaAnp)}</p>
        <div style="padding: 14px 16px; border-radius: 8px; background: #f6f8f7; border: 1px solid #e3e8e5; white-space: pre-line;">${escapeHtml(safeText)}</div>
        <p style="margin: 16px 0 0; font-size: 12px; color: #56615b;">Disparado por ${escapeHtml(params.disparadoPor)} · Retroativo Automático</p>
        <hr style="border: 0; border-top: 1px solid #eaeeec; margin: 14px 0;" />
        <p style="margin: 0; font-size: 11px; line-height: 1.45; color: #68736d;">${escapeHtml(LGPD_EMAIL_GOVERNANCE_NOTE)}</p>
      </div>
    </div>
  `;
}

export interface DeliverAlertInput {
  tipo: AlertType;
  contratoCodigo?: string;
  cliente: string;
  pracaAnp: string;
  assunto: string;
  mensagem: string;
  disparadoPor: string;
  recipientEmails: string[];
  details?: Record<string, unknown>;
}

export interface DeliverAlertResult {
  status: AlertDeliveryStatus;
  errorMsg: string | null;
  messageId?: string;
  supabaseTablesReady: boolean;
  log: AlertLogEntry;
}

/**
 * Envia o e-mail via SMTP (quando configurado) ou registra em modo simulação,
 * gravando o log de auditoria em `alertas_historico` no Supabase.
 */
export async function deliverAndLogAlert(
  input: DeliverAlertInput
): Promise<DeliverAlertResult> {
  const safeText =
    input.mensagem ||
    `Boletim automático de monitoramento Diesel S-10 (${input.pracaAnp}) — Contrato ${input.contratoCodigo || 'N/A'} (${input.cliente}).`;

  const htmlBody = buildAlertEmailHtml({
    assunto: input.assunto,
    cliente: input.cliente,
    contratoCodigo: input.contratoCodigo,
    pracaAnp: input.pracaAnp,
    mensagem: safeText,
    disparadoPor: input.disparadoPor,
  });

  const smtp = getSmtpConfig();
  let status: AlertDeliveryStatus = 'SIMULADO_SEM_SMTP';
  let errorMsg: string | null = null;
  let messageId: string | undefined;

  if (smtp.configured) {
    const sendRes = await sendEmailViaSmtp({
      to: input.recipientEmails,
      subject: input.assunto,
      text: `${safeText}\n\n---\n${LGPD_EMAIL_GOVERNANCE_NOTE}`,
      html: htmlBody,
    });
    if (sendRes.sent) {
      status = 'ENVIADO';
      messageId = sendRes.messageId;
    } else {
      status = 'ERRO';
      errorMsg = sendRes.error || 'Falha no envio SMTP.';
    }
  }

  const savedLog = await insertAlertLogToSupabase({
    tipo: input.tipo,
    contrato_codigo: input.contratoCodigo,
    praca_anp: input.pracaAnp,
    assunto: input.assunto,
    destinatarios: input.recipientEmails,
    status,
    mensagem_erro: errorMsg,
    detalhes: { ...(input.details || {}), messageId: messageId || null },
    disparado_por: input.disparadoPor,
  });

  const log: AlertLogEntry = savedLog.row || {
    id: `local-${Date.now().toString(36)}`,
    tipo: input.tipo,
    contrato_codigo: input.contratoCodigo,
    praca_anp: input.pracaAnp,
    assunto: input.assunto,
    destinatarios: input.recipientEmails,
    total_destinatarios: input.recipientEmails.length,
    status,
    mensagem_erro: errorMsg,
    detalhes: { ...(input.details || {}), messageId: messageId || null },
    disparado_por: input.disparadoPor,
    criado_em: new Date().toISOString(),
  };

  return {
    status,
    errorMsg,
    messageId,
    supabaseTablesReady: savedLog.tablesReady,
    log,
  };
}
