/**
 * Módulo de criptografia e validação de cookies de sessão 100% compatível
 * com Edge Runtime (Next.js middleware.ts) e Node.js (API Route Handlers),
 * usando exclusivamente Web Crypto API (HMAC-SHA256).
 */

export type UserRole = 'ADMIN' | 'GESTOR' | 'AUDITOR';

export const AUTH_SESSION_COOKIE = 'retroativo_auth_session';
export const AUTH_PENDING_COOKIE = 'retroativo_auth_pending';

export const AUTH_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 horas (sessão curta segura)
export const AUTH_PENDING_TTL_MS = 10 * 60 * 1000; // 10 minutos para digitar o código OTP

export interface VerifiedSessionPayload {
  v: 3;
  scope: 'verified_2fa';
  jti: string;
  sub: string;
  email: string;
  nome: string;
  role: UserRole;
  canExport: boolean;
  iat: number;
  exp: number;
}

export interface Pending2faPayload {
  v: 3;
  scope: 'pending_2fa';
  jti: string;
  otpId: string;
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

export type AuthTokenPayload = VerifiedSessionPayload | Pending2faPayload;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  try {
    const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function getAuthSigningSecretRaw(overrideSecret?: string): string | null {
  const raw = (
    overrideSecret ??
    process.env.AUTH_SESSION_SECRET ??
    process.env.ADMIN_SESSION_SECRET ??
    ''
  ).trim();
  if (raw.length < 16) return null;
  return raw;
}

export function isAuthSecretConfigured(overrideSecret?: string): boolean {
  return getAuthSigningSecretRaw(overrideSecret) !== null;
}

async function importHmacKey(purpose: string, overrideSecret?: string): Promise<CryptoKey | null> {
  const secret = getAuthSigningSecretRaw(overrideSecret);
  if (!secret) return null;

  // Separação de domínio por finalidade (sessão vs pré-2FA)
  const material = encoder.encode(`retroativo-auth-v3:${purpose}:${secret}`);
  const keyDigest = await crypto.subtle.digest('SHA-256', material);
  return crypto.subtle.importKey(
    'raw',
    keyDigest,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function generateRandomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function signPayload(
  payload: AuthTokenPayload,
  purpose: 'verified_2fa' | 'pending_2fa',
  overrideSecret?: string
): Promise<string> {
  const key = await importHmacKey(purpose, overrideSecret);
  if (!key) {
    throw new Error(
      'Segredo de sessão não configurado. Defina AUTH_SESSION_SECRET ou ADMIN_SESSION_SECRET (>= 16 caracteres).'
    );
  }

  const encodedPayload = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedPayload));
  const encodedSig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${encodedPayload}.${encodedSig}`;
}

async function verifySignedToken<T extends AuthTokenPayload>(
  token: string | null | undefined,
  expectedPurpose: 'verified_2fa' | 'pending_2fa',
  overrideSecret?: string
): Promise<T | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  const key = await importHmacKey(expectedPurpose, overrideSecret);
  if (!key) return null;

  const sigBytes = base64UrlToBytes(encodedSig);
  if (!sigBytes || sigBytes.length !== 32) return null;

  const sigBuffer = new Uint8Array(sigBytes).buffer;
  const validSig = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBuffer,
    encoder.encode(encodedPayload)
  );
  if (!validSig) return null;

  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!payloadBytes) return null;

  try {
    const parsed = JSON.parse(decoder.decode(payloadBytes)) as T;
    if (
      parsed.v !== 3 ||
      parsed.scope !== expectedPurpose ||
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      typeof parsed.jti !== 'string' ||
      !parsed.jti ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function issueVerifiedSessionToken(
  input: {
    sub: string;
    email: string;
    nome: string;
    role: UserRole;
    canExport: boolean;
  },
  options?: { ttlMs?: number; secretOverride?: string }
): Promise<{ token: string; payload: VerifiedSessionPayload }> {
  const now = Date.now();
  const ttlMs = options?.ttlMs ?? AUTH_SESSION_TTL_MS;
  const payload: VerifiedSessionPayload = {
    v: 3,
    scope: 'verified_2fa',
    jti: generateRandomId(),
    sub: input.sub,
    email: input.email.toLowerCase(),
    nome: input.nome,
    role: input.role,
    canExport: input.role === 'AUDITOR' ? false : Boolean(input.canExport),
    iat: now,
    exp: now + ttlMs,
  };

  const token = await signPayload(payload, 'verified_2fa', options?.secretOverride);
  return { token, payload };
}

export async function verifyVerifiedSessionToken(
  token: string | null | undefined,
  secretOverride?: string
): Promise<VerifiedSessionPayload | null> {
  const parsed = await verifySignedToken<VerifiedSessionPayload>(
    token,
    'verified_2fa',
    secretOverride
  );
  if (!parsed) return null;
  if (parsed.role !== 'ADMIN' && parsed.role !== 'GESTOR' && parsed.role !== 'AUDITOR') {
    return null;
  }
  return parsed;
}

export async function issuePending2faToken(
  input: {
    otpId: string;
    sub: string;
    email: string;
  },
  options?: { ttlMs?: number; secretOverride?: string }
): Promise<{ token: string; payload: Pending2faPayload }> {
  const now = Date.now();
  const ttlMs = options?.ttlMs ?? AUTH_PENDING_TTL_MS;
  const payload: Pending2faPayload = {
    v: 3,
    scope: 'pending_2fa',
    jti: generateRandomId(),
    otpId: input.otpId,
    sub: input.sub,
    email: input.email.toLowerCase(),
    iat: now,
    exp: now + ttlMs,
  };

  const token = await signPayload(payload, 'pending_2fa', options?.secretOverride);
  return { token, payload };
}

export async function verifyPending2faToken(
  token: string | null | undefined,
  secretOverride?: string
): Promise<Pending2faPayload | null> {
  const parsed = await verifySignedToken<Pending2faPayload>(
    token,
    'pending_2fa',
    secretOverride
  );
  if (!parsed || typeof parsed.otpId !== 'string' || !parsed.otpId) return null;
  return parsed;
}

export function normalizeUserRole(raw?: string | null): UserRole {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'ADMIN') return 'ADMIN';
  if (upper === 'GESTOR') return 'GESTOR';
  return 'AUDITOR';
}
