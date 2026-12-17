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
import {
  applyServerContractCreation,
  applyServerContractDeletion,
  applyServerContractsReset,
  applyServerContractUpdate,
  fetchAuditRecordsForWorkspace,
  getUiContractsForResponse,
  getUiContractsForResponseAsync,
  mapAuditEntryToUiRecord,
  validateAndNormalizeContractInput,
} from '@/lib/contractsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = authorizeAdminApiRequest(req);
  const maskUnauthenticated =
    !auth.authorized && process.env.CONTRACTS_REQUIRE_PIN_FOR_READ === 'true';

  const contracts = await getUiContractsForResponseAsync(maskUnauthenticated);
  const auditRecords = await fetchAuditRecordsForWorkspace(auth.authorized);

  return NextResponse.json(
    {
      success: true,
      authenticated: auth.authorized,
      expiresAt: auth.expiresAt,
      pinConfigured: isAdminPinConfigured(),
      masked: maskUnauthenticated,
      contracts,
      auditRecords,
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
  const userAgent = req.headers.get('user-agent') || 'unknown';
  const operador = String(body.operador || 'Gestão Contratual').trim().slice(0, 120);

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
          error: `Muitas tentativas inválidas. Aguarde ${rateCheck.retryAfterSeconds}s.`,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        }
      );
    }

    const pinValid = verifyAdminPinValue(pin);
    const attempt = recordPinAttempt(ip, pinValid);
    if (!pinValid) {
      if (attempt.locked) {
        return NextResponse.json(
          {
            success: false,
            error: `Bloqueio temporário anti-força bruta ativo por ${attempt.retryAfterSeconds}s.`,
            retryAfterSeconds: attempt.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(attempt.retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: 'PIN administrativo incorreto.',
          remainingAttempts: attempt.remainingAttempts,
        },
        { status: 401 }
      );
    }

    const issued = issueAdminSessionToken();
    const contracts = await getUiContractsForResponseAsync(false);
    const auditRecords = await fetchAuditRecordsForWorkspace(true);
    const res = NextResponse.json({
      success: true,
      authenticated: true,
      expiresAt: issued.expiresAt,
      pinConfigured: true,
      contracts,
      auditRecords,
    });
    return attachAdminSessionCookie(res, issued.token, issued.expiresAt);
  }

  // Todas as mutações contratuais exigem autorização administrativa válida por PIN no backend
  const auth = authorizeAdminApiRequest(req, { bodyToken, allowDirectPin: pin });
  if (!auth.authorized) {
    return NextResponse.json(
      {
        success: false,
        error: 'Alteração bloqueada: informe o PIN administrativo para modificar parâmetros de contrato.',
      },
      { status: 401 }
    );
  }

  if (action === 'update') {
    const contractPayload =
      body.contract && typeof body.contract === 'object'
        ? (body.contract as Record<string, unknown>)
        : {};
    const validation = validateAndNormalizeContractInput(contractPayload);
    if (!validation.ok || !validation.contract) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Parâmetros contratuais inválidos.' },
        { status: 400 }
      );
    }

    const result = await applyServerContractUpdate({
      contract: validation.contract,
      operador,
      ip: auth.ip,
      userAgent,
    });

    return NextResponse.json({
      success: true,
      contract: result.updated,
      contracts: getUiContractsForResponse(false),
      auditRecord: mapAuditEntryToUiRecord(result.audit, true),
    });
  }

  if (action === 'create') {
    const contractPayload =
      body.contract && typeof body.contract === 'object'
        ? (body.contract as Record<string, unknown>)
        : {};
    const validation = validateAndNormalizeContractInput(contractPayload);
    if (!validation.ok || !validation.contract) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Parâmetros contratuais inválidos.' },
        { status: 400 }
      );
    }

    const closeSourceId =
      typeof body.closeSourceId === 'string' && body.closeSourceId.trim()
        ? body.closeSourceId.trim()
        : undefined;

    const result = await applyServerContractCreation({
      contract: validation.contract,
      closeSourceId,
      operador,
      ip: auth.ip,
      userAgent,
    });

    return NextResponse.json({
      success: true,
      contract: result.created,
      contracts: result.contracts,
      auditRecord: mapAuditEntryToUiRecord(result.audit, true),
    });
  }

  if (action === 'delete') {
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Identificador do contrato obrigatório.' },
        { status: 400 }
      );
    }

    const result = await applyServerContractDeletion({
      id,
      operador,
      ip: auth.ip,
      userAgent,
    });

    if (!result.ok || !result.contracts || !result.audit) {
      return NextResponse.json(
        { success: false, error: result.error || 'Não foi possível excluir o contrato.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      contracts: result.contracts,
      auditRecord: mapAuditEntryToUiRecord(result.audit, true),
    });
  }

  if (action === 'reset') {
    const result = await applyServerContractsReset({
      operador,
      ip: auth.ip,
      userAgent,
    });

    return NextResponse.json({
      success: true,
      contracts: result.contracts,
      auditRecord: mapAuditEntryToUiRecord(result.audit, true),
    });
  }

  return NextResponse.json(
    { success: false, error: 'Ação contratual desconhecida.' },
    { status: 400 }
  );
}
