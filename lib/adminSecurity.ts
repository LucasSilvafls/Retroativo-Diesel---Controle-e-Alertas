import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';

export const ADMIN_SESSION_COOKIE = 'retroativo_admin_session';
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const RATE_LIMIT_MAX_FAILURES = 5;
const MAX_TRACKED_IPS = 5000;
const MAX_REVOKED_JTIS = 5000;

interface RateLimitBucket {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

interface AdminTokenPayload {
  v: 2;
  jti: string;
  iat: number;
  exp: number;
  scope: 'admin';
}

const pinRateLimits = new Map<string, RateLimitBucket>();
const actionRateLimits = new Map<string, number>();
const revokedTokens = new Map<string, number>();

// Chave efêmera gerada por boot caso nenhum segredo de servidor esteja definido (testes/dev local).
// Nunca permite forja externa nem usa segredo estático previsível no código.
const EPHEMERAL_BOOT_SECRET = crypto.randomBytes(32);

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  // Compara digests SHA-256 de tamanho fixo (32 bytes) para não vazar o comprimento da string
  const digestA = sha256Buffer(a);
  const digestB = sha256Buffer(b);
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Gera um hash scrypt seguro no formato `scrypt:<saltHex>:<derivedKeyHex>`
 * (sem `$`, evitando expansão acidental de variáveis em `.env`/PowerShell/Bash)
 * para armazenamento em `ALERT_ADMIN_PIN_HASH`.
 */
export function hashAdminPinScrypt(pin: string, saltHex?: string): string {
  const normalized = pin.trim();
  if (normalized.length < 4) {
    throw new Error('O PIN administrativo deve possuir ao menos 4 caracteres.');
  }
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(normalized, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

function getConfiguredPinHash(): string | null {
  const raw = (process.env.ALERT_ADMIN_PIN_HASH || process.env.ADMIN_PIN_HASH || '').trim();
  return raw.startsWith('scrypt:') || raw.startsWith('scrypt$') ? raw : null;
}

function getConfiguredPlainPin(): string | null {
  const raw = (process.env.ALERT_ADMIN_PIN || process.env.ADMIN_PIN || '').trim();
  if (!raw || raw.length < 4) return null;
  return raw;
}

export function isAdminPinConfigured(): boolean {
  return Boolean(getConfiguredPinHash() || getConfiguredPlainPin());
}

/**
 * Valida o PIN administrativo em modo FAIL-CLOSED (sem fallback hardcoded '2026').
 * Prioriza `ALERT_ADMIN_PIN_HASH` (scrypt); se ausente, aceita `ALERT_ADMIN_PIN` explícito (>= 4 chars)
 * comparado via SHA-256 + timingSafeEqual.
 */
export function verifyAdminPinValue(pin?: string | null): boolean {
  if (!pin || typeof pin !== 'string') return false;
  const candidate = pin.trim();
  if (!candidate || candidate.length > 128) return false;

  const configuredHash = getConfiguredPinHash();
  if (configuredHash) {
    const delimiter = configuredHash.startsWith('scrypt:') ? ':' : '$';
    const parts = configuredHash.split(delimiter);
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    try {
      const salt = Buffer.from(parts[1], 'hex');
      const expectedKey = Buffer.from(parts[2], 'hex');
      if (salt.length < 8 || expectedKey.length !== 64) return false;
      const derived = crypto.scryptSync(candidate, salt, 64, { N: 16384, r: 8, p: 1 });
      return crypto.timingSafeEqual(derived, expectedKey);
    } catch {
      return false;
    }
  }

  const configuredPlain = getConfiguredPlainPin();
  if (!configuredPlain) {
    // Fail-closed: jamais permite PIN padrão quando variável de ambiente não está configurada
    return false;
  }

  return constantTimeStringEqual(candidate, configuredPlain);
}

/**
 * Deriva chave HMAC-SHA256 exclusiva de 256 bits para assinatura de tokens de sessão,
 * estritamente separada do PIN administrativo (impede brute-force offline do PIN a partir do token).
 */
function getSessionSigningKey(): Buffer {
  const explicitSecret = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (explicitSecret.length >= 16) {
    return Buffer.from(
      crypto.hkdfSync(
        'sha256',
        Buffer.from(explicitSecret, 'utf8'),
        Buffer.from('retroativo-admin-session-salt-v2', 'utf8'),
        Buffer.from('retroativo-admin-session-hmac-v2', 'utf8'),
        32
      )
    );
  }

  const serviceRole = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (serviceRole.length >= 24 && !serviceRole.includes('sua-chave')) {
    return Buffer.from(
      crypto.hkdfSync(
        'sha256',
        Buffer.from(serviceRole, 'utf8'),
        Buffer.from('retroativo-srk-derived-salt-v2', 'utf8'),
        Buffer.from('retroativo-admin-session-hmac-v2', 'utf8'),
        32
      )
    );
  }

  return EPHEMERAL_BOOT_SECRET;
}

function cleanupRevokedTokens(now = Date.now()): void {
  if (revokedTokens.size === 0) return;
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) {
      revokedTokens.delete(jti);
    }
  }
  while (revokedTokens.size > MAX_REVOKED_JTIS) {
    const oldest = revokedTokens.keys().next().value;
    if (!oldest) break;
    revokedTokens.delete(oldest);
  }
}

export function issueAdminSessionToken(ttlMs = SESSION_TTL_MS): {
  token: string;
  expiresAt: number;
  jti: string;
} {
  const now = Date.now();
  const expiresAt = now + ttlMs;
  const jti = crypto.randomUUID();
  const payloadObj: AdminTokenPayload = {
    v: 2,
    jti,
    iat: now,
    exp: expiresAt,
    scope: 'admin',
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');

  return { token: `${payload}.${sig}`, expiresAt, jti };
}

export function verifyAdminSessionToken(token?: string | null): {
  valid: boolean;
  payload?: AdminTokenPayload;
} {
  if (!token || typeof token !== 'string' || token.length > 1024) {
    return { valid: false };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');

  if (!constantTimeStringEqual(providedSig, expectedSig)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as Partial<AdminTokenPayload>;
    const now = Date.now();
    if (
      parsed?.v !== 2 ||
      parsed?.scope !== 'admin' ||
      typeof parsed.jti !== 'string' ||
      !parsed.jti ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return { valid: false };
    }

    cleanupRevokedTokens(now);
    if (revokedTokens.has(parsed.jti)) {
      return { valid: false };
    }

    return { valid: true, payload: parsed as AdminTokenPayload };
  } catch {
    return { valid: false };
  }
}

export function revokeAdminSessionToken(token?: string | null): void {
  const verified = verifyAdminSessionToken(token);
  if (verified.valid && verified.payload) {
    cleanupRevokedTokens();
    revokedTokens.set(verified.payload.jti, verified.payload.exp);
  }
}

export function extractClientIp(req?: Request | NextRequest | null): string {
  if (!req) return 'unknown';
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const firstIp = xff.split(',')[0]?.trim();
    if (firstIp) return firstIp.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'local';
}

function cleanupPinRateLimits(now = Date.now()): void {
  for (const [ip, bucket] of pinRateLimits.entries()) {
    const windowExpired = now - bucket.firstFailureAt > RATE_LIMIT_WINDOW_MS;
    const lockExpired = bucket.lockedUntil <= now;
    if (windowExpired && lockExpired) {
      pinRateLimits.delete(ip);
    }
  }
  while (pinRateLimits.size > MAX_TRACKED_IPS) {
    const oldest = pinRateLimits.keys().next().value;
    if (!oldest) break;
    pinRateLimits.delete(oldest);
  }
}

export function checkPinRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  cleanupPinRateLimits(now);
  const bucket = pinRateLimits.get(ip);
  if (!bucket) {
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: RATE_LIMIT_MAX_FAILURES };
  }

  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
      remainingAttempts: 0,
    };
  }

  if (now - bucket.firstFailureAt > RATE_LIMIT_WINDOW_MS) {
    pinRateLimits.delete(ip);
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: RATE_LIMIT_MAX_FAILURES };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, RATE_LIMIT_MAX_FAILURES - bucket.failures),
  };
}

export function recordPinAttempt(ip: string, success: boolean): {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  cleanupPinRateLimits(now);

  if (success) {
    pinRateLimits.delete(ip);
    return { locked: false, retryAfterSeconds: 0, remainingAttempts: RATE_LIMIT_MAX_FAILURES };
  }

  const existing = pinRateLimits.get(ip);
  if (!existing || now - existing.firstFailureAt > RATE_LIMIT_WINDOW_MS) {
    pinRateLimits.set(ip, {
      failures: 1,
      firstFailureAt: now,
      lockedUntil: 0,
    });
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: RATE_LIMIT_MAX_FAILURES - 1,
    };
  }

  existing.failures += 1;
  if (existing.failures >= RATE_LIMIT_MAX_FAILURES) {
    existing.lockedUntil = now + RATE_LIMIT_WINDOW_MS;
    pinRateLimits.set(ip, existing);
    return {
      locked: true,
      retryAfterSeconds: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000),
      remainingAttempts: 0,
    };
  }

  pinRateLimits.set(ip, existing);
  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, RATE_LIMIT_MAX_FAILURES - existing.failures),
  };
}

export function resetRateLimitsForTesting(): void {
  pinRateLimits.clear();
  actionRateLimits.clear();
  revokedTokens.clear();
}

export function checkActionCooldown(key: string, cooldownMs: number): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const availableAt = actionRateLimits.get(key) || 0;
  if (availableAt > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((availableAt - now) / 1000)),
    };
  }
  if (actionRateLimits.size > MAX_TRACKED_IPS) {
    for (const [k, exp] of actionRateLimits.entries()) {
      if (exp <= now) actionRateLimits.delete(k);
    }
  }
  actionRateLimits.set(key, now + cooldownMs);
  return { allowed: true, retryAfterSeconds: 0 };
}

function readCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(';');
  for (const seg of segments) {
    const idx = seg.indexOf('=');
    if (idx === -1) continue;
    const k = seg.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(seg.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractAdminTokenFromRequest(
  req?: Request | NextRequest | null,
  bodyToken?: string | null
): string | null {
  if (!req) return typeof bodyToken === 'string' ? bodyToken : null;

  // 1. Cookie HttpOnly tem prioridade
  const nextReq = req as NextRequest;
  const cookieToken =
    nextReq.cookies?.get?.(ADMIN_SESSION_COOKIE)?.value ||
    readCookieFromHeader(req.headers.get('cookie'), ADMIN_SESSION_COOKIE);
  if (cookieToken) return cookieToken;

  // 2. Headers explícitos para chamadas programáticas/testes
  const headerToken =
    req.headers.get('x-admin-token') || req.headers.get('x-alerts-token');
  if (headerToken) return headerToken.trim();

  return typeof bodyToken === 'string' && bodyToken.trim() ? bodyToken.trim() : null;
}

/**
 * Proteção CSRF complementar ao SameSite=Strict para mutações autenticadas via cookie.
 */
export function verifySameOriginMutation(req: Request | NextRequest): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!origin || !host) {
    // Chamadas server-to-server sem header Origin (ex.: CLI/testes) ou mesmo host
    return true;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = host.split(',')[0].trim().toLowerCase();
    if (originHost === expectedHost) return true;

    const configuredAppUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim();
    if (configuredAppUrl) {
      const appHost = new URL(configuredAppUrl).host.toLowerCase();
      if (originHost === appHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function authorizeAdminApiRequest(
  req: Request | NextRequest,
  options?: { bodyToken?: string | null; allowDirectPin?: string | null }
): {
  authorized: boolean;
  csrfBlocked?: boolean;
  ip: string;
  token: string | null;
  expiresAt?: number;
} {
  const ip = extractClientIp(req);

  if (!verifySameOriginMutation(req)) {
    return { authorized: false, csrfBlocked: true, ip, token: null };
  }

  const token = extractAdminTokenFromRequest(req, options?.bodyToken);
  const verified = verifyAdminSessionToken(token);
  if (verified.valid && verified.payload) {
    return {
      authorized: true,
      ip,
      token,
      expiresAt: verified.payload.exp,
    };
  }

  // Caso uma chamada programática envie PIN direto, respeita o rate limit por IP
  const directPin = options?.allowDirectPin;
  if (directPin && typeof directPin === 'string') {
    const rl = checkPinRateLimit(ip);
    if (!rl.allowed) {
      return { authorized: false, ip, token: null };
    }
    const pinOk = verifyAdminPinValue(directPin);
    recordPinAttempt(ip, pinOk);
    if (pinOk) {
      return { authorized: true, ip, token: null };
    }
  }

  return { authorized: false, ip, token: null };
}

export function attachAdminSessionCookie(
  res: NextResponse,
  token: string,
  expiresAt: number
): NextResponse {
  const maxAgeSeconds = Math.max(1, Math.floor((expiresAt - Date.now()) / 1000));
  res.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: maxAgeSeconds,
  });
  return res;
}

export function clearAdminSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
  return res;
}

/**
 * Verifica autorização de jobs Cron em modo FAIL-CLOSED (exige `CRON_SECRET` configurado).
 */
export function verifyCronAuthorization(req: Request | NextRequest): {
  authorized: boolean;
  configured: boolean;
} {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret || cronSecret.length < 16) {
    return { authorized: false, configured: false };
  }

  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { authorized: false, configured: true };
  }

  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided) {
    return { authorized: false, configured: true };
  }

  return {
    authorized: constantTimeStringEqual(provided, cronSecret),
    configured: true,
  };
}
