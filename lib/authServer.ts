import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from './adminSecurity';
import { escapeHtml, sendEmailViaSmtp } from './alertsServer';
import {
  AUTH_PENDING_COOKIE,
  AUTH_PENDING_TTL_MS,
  AUTH_SESSION_COOKIE,
  AUTH_SESSION_TTL_MS,
  getAuthSigningSecretRaw,
  issuePending2faToken,
  issueVerifiedSessionToken,
  normalizeUserRole,
  type Pending2faPayload,
  type UserRole,
  verifyPending2faToken,
  verifyVerifiedSessionToken,
} from './sessionCrypto';

export type { UserRole };

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutos
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 segundos

const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_MAX_FAILURES = 6;
const MAX_MAP_ENTRIES = 5000;

interface RateBucket {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  nome: string;
  cargo?: string | null;
  role: UserRole;
  active: boolean;
  canExport: boolean;
  sessionJti: string;
  expiresAt: number;
}

export interface SecurityAuditRecord {
  id: string;
  user_id: string | null;
  email: string | null;
  perfil: string | null;
  acao: string;
  recurso: string | null;
  ip_origem: string | null;
  user_agent: string | null;
  detalhes: Record<string, unknown>;
  criado_em: string;
}

const loginRateBuckets = new Map<string, RateBucket>();
const revokedSessionJtis = new Map<string, number>();
const memoryAuditFallback: SecurityAuditRecord[] = [];

function pruneMapBySize<T>(map: Map<string, T>) {
  if (map.size < MAX_MAP_ENTRIES) return;
  const oldestKey = map.keys().next().value;
  if (oldestKey) map.delete(oldestKey);
}

function getNormalizedSupabaseOrigin(): string | null {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  if (!raw || raw.includes('placeholder')) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = getNormalizedSupabaseOrigin();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getSupabaseAnonAuthClient(): SupabaseClient | null {
  const url = getNormalizedSupabaseOrigin();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function maskEmailAddress(email: string): string {
  const [local, domain] = email.toLowerCase().split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(3, Math.min(6, local.length - visible.length)))}@${domain}`;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtpCode(code: string, userId: string, secretOverride?: string): string {
  const secret = getAuthSigningSecretRaw(secretOverride);
  if (!secret) {
    throw new Error('AUTH_SESSION_SECRET ou ADMIN_SESSION_SECRET não configurado.');
  }
  return crypto
    .createHmac('sha256', `${secret}:otp-v1`)
    .update(`${userId}:${code.trim()}`)
    .digest('hex');
}

export function verifyOtpHashConstantTime(
  candidateCode: string,
  userId: string,
  expectedHash: string,
  secretOverride?: string
): boolean {
  const normalized = candidateCode.replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  try {
    const candidateHash = hashOtpCode(normalized, userId, secretOverride);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const bucket = loginRateBuckets.get(key);
  if (!bucket) return { allowed: true };

  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
    };
  }
  if (now - bucket.firstFailureAt > LOGIN_RATE_WINDOW_MS) {
    loginRateBuckets.delete(key);
    return { allowed: true };
  }
  return { allowed: true };
}

export function recordLoginAttempt(key: string, success: boolean): void {
  if (success) {
    loginRateBuckets.delete(key);
    return;
  }
  const now = Date.now();
  const existing = loginRateBuckets.get(key);
  if (!existing || now - existing.firstFailureAt > LOGIN_RATE_WINDOW_MS) {
    pruneMapBySize(loginRateBuckets);
    loginRateBuckets.set(key, { failures: 1, firstFailureAt: now, lockedUntil: 0 });
    return;
  }
  existing.failures += 1;
  if (existing.failures >= LOGIN_RATE_MAX_FAILURES) {
    existing.lockedUntil = now + LOGIN_RATE_WINDOW_MS;
  }
  loginRateBuckets.set(key, existing);
}

export function revokeAuthSessionJti(jti: string | null | undefined, exp?: number): void {
  if (!jti) return;
  pruneMapBySize(revokedSessionJtis);
  revokedSessionJtis.set(jti, exp ?? Date.now() + AUTH_SESSION_TTL_MS);
}

function isSessionJtiRevoked(jti: string): boolean {
  const exp = revokedSessionJtis.get(jti);
  if (!exp) return false;
  if (exp <= Date.now()) {
    revokedSessionJtis.delete(jti);
    return false;
  }
  return true;
}

export function attachVerifiedSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set({
    name: AUTH_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(AUTH_SESSION_TTL_MS / 1000),
  });
  return res;
}

export function attachPending2faCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set({
    name: AUTH_PENDING_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(AUTH_PENDING_TTL_MS / 1000),
  });
  return res;
}

export function clearAuthCookies(res: NextResponse): NextResponse {
  const base = {
    value: '',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  };
  res.cookies.set({ name: AUTH_SESSION_COOKIE, ...base });
  res.cookies.set({ name: AUTH_PENDING_COOKIE, ...base });
  return res;
}

export function clearPending2faCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: AUTH_PENDING_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}

export async function recordSecurityAudit(params: {
  userId?: string | null;
  email?: string | null;
  role?: string | null;
  acao: string;
  recurso?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  detalhes?: Record<string, unknown>;
}): Promise<void> {
  const entry: SecurityAuditRecord = {
    id: crypto.randomUUID(),
    user_id: params.userId ?? null,
    email: params.email ? params.email.toLowerCase() : null,
    perfil: params.role ?? null,
    acao: params.acao,
    recurso: params.recurso ?? null,
    ip_origem: params.ip ? params.ip.slice(0, 64) : null,
    user_agent: params.userAgent ? params.userAgent.slice(0, 255) : null,
    detalhes: params.detalhes ?? {},
    criado_em: new Date().toISOString(),
  };

  memoryAuditFallback.unshift(entry);
  if (memoryAuditFallback.length > 200) {
    memoryAuditFallback.pop();
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return;

  try {
    await admin.from('security_audit_logs').insert({
      user_id: entry.user_id,
      email: entry.email,
      perfil: entry.perfil,
      acao: entry.acao,
      recurso: entry.recurso,
      ip_origem: entry.ip_origem,
      user_agent: entry.user_agent,
      detalhes: entry.detalhes,
    });
  } catch {
    // Mantém fallback em memória sem derrubar a requisição
  }
}

export async function listSecurityAuditLogs(limit = 100): Promise<SecurityAuditRecord[]> {
  const safeLimit = Math.min(Math.max(1, limit), 300);
  const admin = getSupabaseAdminClient();
  if (!admin) return memoryAuditFallback.slice(0, safeLimit);

  try {
    const { data, error } = await admin
      .from('security_audit_logs')
      .select('id, user_id, email, perfil, acao, recurso, ip_origem, user_agent, detalhes, criado_em')
      .order('criado_em', { ascending: false })
      .limit(safeLimit);

    if (error || !Array.isArray(data)) {
      return memoryAuditFallback.slice(0, safeLimit);
    }
    return data as SecurityAuditRecord[];
  } catch {
    return memoryAuditFallback.slice(0, safeLimit);
  }
}

export interface UserProfileRow {
  id: string;
  nome: string;
  email: string;
  cargo?: string | null;
  perfil: UserRole;
  ativo: boolean;
  pode_exportar: boolean;
  ultimo_login_em?: string | null;
  criado_em?: string | null;
}

export async function fetchUserProfileById(userId: string): Promise<UserProfileRow | null> {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  const { data, error } = await admin
    .from('perfis_usuario')
    .select('id, nome, email, cargo, perfil, ativo, pode_exportar, ultimo_login_em, criado_em')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  const role = normalizeUserRole(data.perfil);
  return {
    id: data.id,
    nome: data.nome || data.email,
    email: String(data.email || '').toLowerCase(),
    cargo: data.cargo ?? null,
    perfil: role,
    ativo: data.ativo !== false,
    pode_exportar: role === 'AUDITOR' ? false : Boolean(data.pode_exportar),
    ultimo_login_em: data.ultimo_login_em ?? null,
    criado_em: data.criado_em ?? null,
  };
}

export async function buildAndSendOtpEmail(params: {
  email: string;
  nome: string;
  code: string;
  ip: string;
}): Promise<{ sent: boolean; error?: string }> {
  const appName = process.env.NEXT_PUBLIC_APP_NAME || 'Casagrande — Gestão de Diesel & Tarifas';
  const safeName = escapeHtml(params.nome || 'Usuário');
  const safeCode = escapeHtml(params.code);
  const safeIp = escapeHtml(params.ip || 'desconhecido');

  const subject = `[${params.code}] Código de verificação — ${appName}`;
  const text = [
    `Olá, ${params.nome || 'Usuário'}.`,
    '',
    `Seu código de verificação de acesso ao ${appName} é: ${params.code}`,
    '',
    'Este código expira em 10 minutos e é de uso único.',
    `IP de origem da solicitação: ${params.ip || 'desconhecido'}`,
    '',
    'Se você não tentou fazer login agora, ignore este e-mail e altere sua senha imediatamente.',
  ].join('\n');

  const html = `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#f8fafc; padding:32px 16px; color:#0f172a;">
    <div style="max-width:520px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:14px; overflow:hidden; box-shadow:0 4px 16px rgba(15,23,42,0.06);">
      <div style="background:#0f172a; padding:20px 24px;">
        <p style="margin:0; font-size:12px; letter-spacing:0.08em; text-transform:uppercase; color:#94a3b8; font-weight:700;">Verificação em 2 Etapas</p>
        <h1 style="margin:6px 0 0; font-size:18px; color:#ffffff; font-weight:700;">${escapeHtml(appName)}</h1>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 12px; font-size:14px; color:#334155;">Olá, <strong>${safeName}</strong>.</p>
        <p style="margin:0 0 20px; font-size:14px; color:#475569; line-height:1.5;">
          Digite o código numérico abaixo na tela de acesso para concluir a verificação da sua conta:
        </p>
        <div style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:12px; padding:18px; text-align:center; margin-bottom:20px;">
          <span style="font-family:'Courier New', monospace; font-size:32px; font-weight:800; letter-spacing:0.28em; color:#0f172a;">${safeCode}</span>
        </div>
        <p style="margin:0 0 8px; font-size:12px; color:#64748b;">
          • Válido por <strong>10 minutos</strong> e para uso único.<br/>
          • IP da solicitação: <code>${safeIp}</code>
        </p>
        <p style="margin:16px 0 0; font-size:12px; color:#94a3b8; border-top:1px solid #e2e8f0; padding-top:12px;">
          Se você não reconhece esta tentativa de acesso, não informe este código a ninguém e contate o Administrador.
        </p>
      </div>
    </div>
  </div>`;

  return sendEmailViaSmtp({
    to: [params.email],
    subject,
    text,
    html,
  });
}

export async function createAndDispatchEmailOtp(params: {
  userId: string;
  email: string;
  nome: string;
  ip: string;
  userAgent: string;
}): Promise<
  | { ok: true; pendingToken: string; otpId: string; maskedEmail: string; expiresInSeconds: number }
  | { ok: false; status: number; error: string }
> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: 'Serviço de autenticação não configurado no servidor (SUPABASE_SERVICE_ROLE_KEY ausente).',
    };
  }

  // Invalida códigos anteriores ainda não utilizados para este usuário
  await admin
    .from('auth_email_otps')
    .update({ used_at: new Date().toISOString() })
    .eq('user_id', params.userId)
    .is('used_at', null);

  const code = generateSixDigitOtp();
  const codeHash = hashOtpCode(code, params.userId);
  const expiresAtIso = new Date(Date.now() + OTP_TTL_MS).toISOString();

  const { data: inserted, error: insertError } = await admin
    .from('auth_email_otps')
    .insert({
      user_id: params.userId,
      email: params.email.toLowerCase(),
      code_hash: codeHash,
      expires_at: expiresAtIso,
      attempts: 0,
      max_attempts: OTP_MAX_ATTEMPTS,
      ip_origem: params.ip.slice(0, 64),
      user_agent: params.userAgent.slice(0, 255),
    })
    .select('id')
    .single();

  if (insertError || !inserted?.id) {
    return {
      ok: false,
      status: 500,
      error:
        'Não foi possível registrar o código de verificação no banco. Verifique se a migration 09 foi aplicada no Supabase.',
    };
  }

  const mailResult = await buildAndSendOtpEmail({
    email: params.email,
    nome: params.nome,
    code,
    ip: params.ip,
  });

  if (!mailResult.sent) {
    await admin
      .from('auth_email_otps')
      .update({ used_at: new Date().toISOString() })
      .eq('id', inserted.id);

    await recordSecurityAudit({
      userId: params.userId,
      email: params.email,
      acao: 'OTP_ENVIO_FALHA',
      recurso: '/api/auth/login',
      ip: params.ip,
      userAgent: params.userAgent,
      detalhes: { error: mailResult.error || 'SMTP indisponível' },
    });

    return {
      ok: false,
      status: 503,
      error: `Falha ao enviar o código de verificação por e-mail (${mailResult.error || 'verifique o SMTP'}).`,
    };
  }

  const { token: pendingToken } = await issuePending2faToken({
    otpId: inserted.id,
    sub: params.userId,
    email: params.email,
  });

  await recordSecurityAudit({
    userId: params.userId,
    email: params.email,
    acao: 'OTP_ENVIADO',
    recurso: '/api/auth/login',
    ip: params.ip,
    userAgent: params.userAgent,
    detalhes: { otpId: inserted.id },
  });

  return {
    ok: true,
    pendingToken,
    otpId: inserted.id,
    maskedEmail: maskEmailAddress(params.email),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
  };
}

export async function getPending2faFromRequest(req: NextRequest): Promise<Pending2faPayload | null> {
  const token = req.cookies.get(AUTH_PENDING_COOKIE)?.value || null;
  return verifyPending2faToken(token);
}

export async function getAuthenticatedUserFromRequest(
  req: NextRequest
): Promise<AuthenticatedUser | null> {
  const token = req.cookies.get(AUTH_SESSION_COOKIE)?.value || null;
  const payload = await verifyVerifiedSessionToken(token);
  if (!payload) return null;

  if (isSessionJtiRevoked(payload.jti)) return null;

  // Revalida perfil vivo no banco (se Supabase admin estiver configurado)
  // para garantir revogação imediata quando admin desativa conta ou altera papel.
  const admin = getSupabaseAdminClient();
  if (admin) {
    const profile = await fetchUserProfileById(payload.sub);
    if (!profile || !profile.ativo) {
      return null;
    }
    return {
      id: profile.id,
      email: profile.email,
      nome: profile.nome,
      cargo: profile.cargo,
      role: profile.perfil,
      active: profile.ativo,
      canExport: profile.perfil === 'AUDITOR' ? false : profile.pode_exportar,
      sessionJti: payload.jti,
      expiresAt: payload.exp,
    };
  }

  return {
    id: payload.sub,
    email: payload.email,
    nome: payload.nome,
    role: payload.role,
    active: true,
    canExport: payload.role === 'AUDITOR' ? false : payload.canExport,
    sessionJti: payload.jti,
    expiresAt: payload.exp,
  };
}

export async function requireAuthSession(
  req: NextRequest,
  options?: {
    allowedRoles?: UserRole[];
    requireExport?: boolean;
    resource?: string;
  }
): Promise<
  | { ok: true; user: AuthenticatedUser; ip: string; userAgent: string }
  | { ok: false; response: NextResponse }
> {
  const ip = extractClientIp(req);
  const userAgent = req.headers.get('user-agent') || 'unknown';
  const resource = options?.resource || req.nextUrl.pathname;

  const user = await getAuthenticatedUserFromRequest(req);
  if (!user) {
    await recordSecurityAudit({
      acao: 'ACCESS_DENIED',
      recurso: resource,
      ip,
      userAgent,
      detalhes: { reason: 'unauthenticated_or_inactive' },
    });
    const res = NextResponse.json(
      {
        success: false,
        error: 'Sessão inválida ou expirada. Faça login e confirme o código enviado por e-mail.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
    return { ok: false, response: clearAuthCookies(res) };
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(user.role)) {
    await recordSecurityAudit({
      userId: user.id,
      email: user.email,
      role: user.role,
      acao: 'ACCESS_DENIED',
      recurso: resource,
      ip,
      userAgent,
      detalhes: { reason: 'insufficient_role', requiredRoles: options.allowedRoles },
    });
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: 'Acesso negado para o seu perfil de usuário.',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  if (options?.requireExport && (!user.canExport || user.role === 'AUDITOR')) {
    await recordSecurityAudit({
      userId: user.id,
      email: user.email,
      role: user.role,
      acao: 'ACCESS_DENIED',
      recurso: resource,
      ip,
      userAgent,
      detalhes: { reason: 'export_blocked_for_profile' },
    });
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: 'Exportação de planilhas bloqueada para o seu perfil de acesso.',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  return { ok: true, user, ip, userAgent };
}

export async function finalize2faSession(params: {
  user: UserProfileRow;
  ip: string;
  userAgent: string;
  otpId: string;
}): Promise<{ token: string; expiresAt: number }> {
  const { token, payload } = await issueVerifiedSessionToken({
    sub: params.user.id,
    email: params.user.email,
    nome: params.user.nome,
    role: params.user.perfil,
    canExport: params.user.perfil === 'AUDITOR' ? false : params.user.pode_exportar,
  });

  const admin = getSupabaseAdminClient();
  if (admin) {
    await admin
      .from('perfis_usuario')
      .update({ ultimo_login_em: new Date().toISOString() })
      .eq('id', params.user.id);
  }

  await recordSecurityAudit({
    userId: params.user.id,
    email: params.user.email,
    role: params.user.perfil,
    acao: 'OTP_VALIDADO',
    recurso: '/api/auth/verify-otp',
    ip: params.ip,
    userAgent: params.userAgent,
    detalhes: { otpId: params.otpId, sessionJti: payload.jti },
  });

  return { token, expiresAt: payload.exp };
}
