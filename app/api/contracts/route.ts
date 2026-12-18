import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginMutation } from '@/lib/adminSecurity';
import { recordSecurityAudit, requireAuthSession } from '@/lib/authServer';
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
  const auth = await requireAuthSession(req, { resource: '/api/contracts' });
  if (!auth.ok) return auth.response;

  const isAuditor = auth.user.role === 'AUDITOR';
  const contracts = await getUiContractsForResponseAsync(isAuditor);
  const auditRecords = isAuditor ? [] : await fetchAuditRecordsForWorkspace(true);

  await recordSecurityAudit({
    userId: auth.user.id,
    email: auth.user.email,
    role: auth.user.role,
    acao: isAuditor ? 'VIEW_CONTRACTS_MASKED' : 'VIEW_CONTRACTS',
    recurso: '/api/contracts',
    ip: auth.ip,
    userAgent: auth.userAgent,
    detalhes: { count: contracts.length, masked: isAuditor },
  });

  return NextResponse.json(
    {
      success: true,
      authenticated: true,
      role: auth.user.role,
      canEdit: !isAuditor,
      canExport: auth.user.canExport,
      expiresAt: auth.user.expiresAt,
      masked: isAuditor,
      user: {
        id: auth.user.id,
        email: auth.user.email,
        nome: auth.user.nome,
        role: auth.user.role,
        canExport: auth.user.canExport,
      },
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

  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN', 'GESTOR'],
    resource: '/api/contracts',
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
  // Operador derivado exclusivamente da identidade autenticada (não falsificável pelo cliente)
  const operador = `${auth.user.nome} (${auth.user.email})`.slice(0, 120);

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
      userAgent: auth.userAgent,
    });

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'UPDATE_CONTRACT',
      recurso: `/api/contracts/${result.updated.code}`,
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: { contractId: result.updated.id, code: result.updated.code },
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
      userAgent: auth.userAgent,
    });

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'CREATE_CONTRACT',
      recurso: `/api/contracts/${result.created.code}`,
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: { contractId: result.created.id, code: result.created.code, closeSourceId },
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
      userAgent: auth.userAgent,
    });

    if (!result.ok || !result.contracts || !result.audit) {
      return NextResponse.json(
        { success: false, error: result.error || 'Não foi possível excluir o contrato.' },
        { status: 400 }
      );
    }

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'DELETE_CONTRACT',
      recurso: `/api/contracts/${id}`,
      ip: auth.ip,
      userAgent: auth.userAgent,
      detalhes: { contractId: id },
    });

    return NextResponse.json({
      success: true,
      contracts: result.contracts,
      auditRecord: mapAuditEntryToUiRecord(result.audit, true),
    });
  }

  if (action === 'reset') {
    if (auth.user.role !== 'ADMIN') {
      await recordSecurityAudit({
        userId: auth.user.id,
        email: auth.user.email,
        role: auth.user.role,
        acao: 'ACCESS_DENIED',
        recurso: '/api/contracts#reset',
        ip: auth.ip,
        userAgent: auth.userAgent,
        detalhes: { reason: 'admin_only_reset' },
      });
      return NextResponse.json(
        { success: false, error: 'Apenas administradores podem restaurar os contratos padrão.' },
        { status: 403 }
      );
    }

    const result = await applyServerContractsReset({
      operador,
      ip: auth.ip,
      userAgent: auth.userAgent,
    });

    await recordSecurityAudit({
      userId: auth.user.id,
      email: auth.user.email,
      role: auth.user.role,
      acao: 'RESET_CONTRACTS',
      recurso: '/api/contracts#reset',
      ip: auth.ip,
      userAgent: auth.userAgent,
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
