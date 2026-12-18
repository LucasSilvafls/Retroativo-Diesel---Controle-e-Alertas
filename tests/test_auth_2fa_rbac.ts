import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, test } from 'node:test';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { GET as getAlerts } from '@/app/api/alerts/route';
import { GET as getContracts, POST as postContracts } from '@/app/api/contracts/route';
import { GET as getExportExcel, POST as postExportExcel } from '@/app/api/export-excel/route';
import {
  generateSixDigitOtp,
  hashOtpCode,
  listSecurityAuditLogs,
  verifyOtpHashConstantTime,
} from '@/lib/authServer';
import { computeTariffMemory, INITIAL_CONTRACTS } from '@/lib/contracts-data';
import { resetServerContractsForTesting } from '@/lib/contractsServer';
import {
  AUTH_PENDING_COOKIE,
  AUTH_SESSION_COOKIE,
  issuePending2faToken,
  issueVerifiedSessionToken,
  verifyPending2faToken,
  verifyVerifiedSessionToken,
} from '@/lib/sessionCrypto';

const TEST_SECRET = 'segredo-super-forte-staging-2fa-rbac-2026';

describe('Autenticação Fechada (Fail-Closed), 2FA por E-mail, RBAC e Mascaramento AUDITOR', () => {
  beforeEach(() => {
    resetServerContractsForTesting();
    process.env.AUTH_SESSION_SECRET = TEST_SECRET;
    process.env.ADMIN_SESSION_SECRET = TEST_SECRET;
    // Desabilita Supabase real durante testes unitários isolados
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  });

  test('1. Tokens de sessão 2FA rejeitam adulteração, expiração, segredo ausente e troca de escopo (pending_2fa -> verified_2fa)', async () => {
    const { token: validToken } = await issueVerifiedSessionToken({
      sub: 'user-admin-1',
      email: 'admin@casagrande.com.br',
      nome: 'Admin Teste',
      role: 'ADMIN',
      canExport: true,
    });

    const parsed = await verifyVerifiedSessionToken(validToken);
    assert.ok(parsed);
    assert.equal(parsed.role, 'ADMIN');
    assert.equal(parsed.scope, 'verified_2fa');

    // Token adulterado deve falhar
    const tampered = `${validToken.slice(0, -4)}AAAA`;
    assert.equal(await verifyVerifiedSessionToken(tampered), null);

    // Token expirado deve falhar
    const { token: expired } = await issueVerifiedSessionToken(
      {
        sub: 'user-admin-1',
        email: 'admin@casagrande.com.br',
        nome: 'Admin',
        role: 'ADMIN',
        canExport: true,
      },
      { ttlMs: -1000 }
    );
    assert.equal(await verifyVerifiedSessionToken(expired), null);

    // Token pré-2FA (apenas senha validada) NUNCA pode ser aceito como sessão verified_2fa
    const { token: pendingToken } = await issuePending2faToken({
      otpId: 'otp-123',
      sub: 'user-admin-1',
      email: 'admin@casagrande.com.br',
    });
    assert.ok(await verifyPending2faToken(pendingToken));
    assert.equal(await verifyVerifiedSessionToken(pendingToken), null);

    // Fail-closed sem segredo configurado
    delete process.env.AUTH_SESSION_SECRET;
    delete process.env.ADMIN_SESSION_SECRET;
    assert.equal(await verifyVerifiedSessionToken(validToken), null);
  });

  test('2. Código OTP de 6 dígitos usa hash HMAC com validação em tempo constante e vinculação ao userId', () => {
    const code = generateSixDigitOtp();
    assert.match(code, /^\d{6}$/);

    const hash = hashOtpCode(code, 'user-123');
    assert.equal(verifyOtpHashConstantTime(code, 'user-123', hash), true);
    assert.equal(verifyOtpHashConstantTime('000000', 'user-123', hash), code === '000000');
    assert.equal(verifyOtpHashConstantTime(code, 'outro-user', hash), false);
    assert.equal(verifyOtpHashConstantTime('12345', 'user-123', hash), false);
  });

  test('3. Middleware fail-closed bloqueia páginas e APIs sem 2FA concluído e restringe /admin a ADMIN', async () => {
    // Sem cookie -> / redireciona para /login
    const unauthPage = await middleware(new NextRequest('http://localhost:3000/'));
    assert.equal(unauthPage.status, 307);
    assert.ok(unauthPage.headers.get('location')?.includes('/login'));

    // Sem cookie -> /api/contracts retorna 401
    const unauthApi = await middleware(new NextRequest('http://localhost:3000/api/contracts'));
    assert.equal(unauthApi.status, 401);

    // Apenas etapa 1 (cookie pending_2fa, sem confirmar código do e-mail) continua bloqueado!
    const { token: pendingToken } = await issuePending2faToken({
      otpId: 'otp-999',
      sub: 'user-1',
      email: 'gestor@casagrande.com.br',
    });
    const pendingReq = new NextRequest('http://localhost:3000/api/contracts', {
      headers: { cookie: `${AUTH_PENDING_COOKIE}=${pendingToken}` },
    });
    const pendingRes = await middleware(pendingReq);
    assert.equal(pendingRes.status, 401);

    // GESTOR autenticado com 2FA entra em / mas é bloqueado em /admin/acessos e /api/admin/users
    const { token: gestorToken } = await issueVerifiedSessionToken({
      sub: 'user-gestor',
      email: 'gestor@casagrande.com.br',
      nome: 'Gestor',
      role: 'GESTOR',
      canExport: true,
    });
    const gestorHome = await middleware(
      new NextRequest('http://localhost:3000/', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${gestorToken}` },
      })
    );
    assert.equal(gestorHome.status, 200);

    const gestorAdminApi = await middleware(
      new NextRequest('http://localhost:3000/api/admin/users', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${gestorToken}` },
      })
    );
    assert.equal(gestorAdminApi.status, 403);

    const gestorAdminPage = await middleware(
      new NextRequest('http://localhost:3000/admin/acessos', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${gestorToken}` },
      })
    );
    assert.equal(gestorAdminPage.status, 307);

    // ADMIN autenticado acessa /admin/acessos normalmente
    const { token: adminToken } = await issueVerifiedSessionToken({
      sub: 'user-admin',
      email: 'admin@casagrande.com.br',
      nome: 'Admin',
      role: 'ADMIN',
      canExport: true,
    });
    const adminPage = await middleware(
      new NextRequest('http://localhost:3000/admin/acessos', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${adminToken}` },
      })
    );
    assert.equal(adminPage.status, 200);
  });

  test('4. Perfil AUDITOR recebe tarifas, contratos, gatilhos e valores 100% mascarados/travados e recebe 403 em edição e exportação', async () => {
    const { token: auditorToken } = await issueVerifiedSessionToken({
      sub: 'user-auditor',
      email: 'auditor@casagrande.com.br',
      nome: 'Auditor Interno',
      role: 'AUDITOR',
      canExport: true, // mesmo se tentarem passar true, sistema força false para AUDITOR
    });

    const getReq = new NextRequest('http://localhost:3000/api/contracts', {
      headers: { cookie: `${AUTH_SESSION_COOKIE}=${auditorToken}` },
    });
    const getRes = await getContracts(getReq);
    assert.equal(getRes.status, 200);
    const data = await getRes.json();

    assert.equal(data.masked, true);
    assert.equal(data.canEdit, false);
    assert.equal(data.canExport, false);
    assert.deepEqual(data.auditRecords, []);
    assert.ok(Array.isArray(data.contracts) && data.contracts.length > 0);

    for (const ct of data.contracts) {
      assert.equal(ct.isRestricted, true);
      assert.equal(ct.p0, 0);
      assert.equal(ct.w, 0);
      assert.equal(ct.th, 0);
      assert.equal(ct.prancha, 0);
      assert.equal(ct.plat, 0);
      assert.equal(ct.fleetCount, 0);
      assert.ok(String(ct.client).includes('Sigiloso'));
      assert.ok(String(ct.code).startsWith('CT-BLOQUEADO-'));

      // Motor de cálculo não gera NaN/Infinity para contrato restrito
      const calc = computeTariffMemory(ct, 6.45);
      assert.equal(calc.trig, false);
      assert.equal(calc.rp, 0);
      assert.equal(calc.rl, 0);
      assert.equal(Number.isFinite(calc.grossPct), true);
    }

    // Mutação contratual bloqueada com 403 para AUDITOR
    const mutateReq = new NextRequest('http://localhost:3000/api/contracts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        cookie: `${AUTH_SESSION_COOKIE}=${auditorToken}`,
      },
      body: JSON.stringify({ action: 'update', contract: INITIAL_CONTRACTS[0] }),
    });
    const mutateRes = await postContracts(mutateReq);
    assert.equal(mutateRes.status, 403);

    // Exportação Excel bloqueada com 403 para AUDITOR (GET e POST)
    const expGet = await getExportExcel(
      new NextRequest('http://localhost:3000/api/export-excel', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${auditorToken}` },
      })
    );
    assert.equal(expGet.status, 403);

    const expPost = await postExportExcel(
      new NextRequest('http://localhost:3000/api/export-excel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `${AUTH_SESSION_COOKIE}=${auditorToken}`,
        },
        body: JSON.stringify({ ano: '2026' }),
      })
    );
    assert.equal(expPost.status, 403);

    // Alertas não vazam destinatários/PII para AUDITOR
    const alertsRes = await getAlerts(
      new NextRequest('http://localhost:3000/api/alerts', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${auditorToken}` },
      })
    );
    assert.equal(alertsRes.status, 200);
    const alertsData = await alertsRes.json();
    assert.equal(alertsData.restricted, true);
    assert.deepEqual(alertsData.recipients, []);
    assert.deepEqual(alertsData.history, []);
  });

  test('5. GESTOR com canExport=false é bloqueado na exportação, pode editar contrato e registra auditoria', async () => {
    const { token: gestorNoExport } = await issueVerifiedSessionToken({
      sub: 'user-gestor-2',
      email: 'gestor2@casagrande.com.br',
      nome: 'Gestor Operacional',
      role: 'GESTOR',
      canExport: false,
    });

    const expRes = await getExportExcel(
      new NextRequest('http://localhost:3000/api/export-excel', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${gestorNoExport}` },
      })
    );
    assert.equal(expRes.status, 403);

    // GESTOR não pode executar reset global (exclusivo ADMIN)
    const resetRes = await postContracts(
      new NextRequest('http://localhost:3000/api/contracts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `${AUTH_SESSION_COOKIE}=${gestorNoExport}`,
        },
        body: JSON.stringify({ action: 'reset' }),
      })
    );
    assert.equal(resetRes.status, 403);

    // GESTOR pode editar contrato e gera trilha de auditoria com seu e-mail
    const updateRes = await postContracts(
      new NextRequest('http://localhost:3000/api/contracts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `${AUTH_SESSION_COOKIE}=${gestorNoExport}`,
        },
        body: JSON.stringify({
          action: 'update',
          contract: { ...INITIAL_CONTRACTS[0], p0: 6.12 },
        }),
      })
    );
    assert.equal(updateRes.status, 200);

    const audit = await listSecurityAuditLogs(20);
    assert.ok(
      audit.some(
        (entry) =>
          entry.acao === 'UPDATE_CONTRACT' && entry.email === 'gestor2@casagrande.com.br'
      )
    );
  });

  test('6. Migration 09 define RLS nas tabelas sensíveis, auth_email_otps e security_audit_logs', () => {
    const sqlPath = path.join(process.cwd(), 'database', '09_auth_rbac_otp_auditoria.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.auth_email_otps'));
    assert.ok(sql.includes('ALTER TABLE public.auth_email_otps ENABLE ROW LEVEL SECURITY'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.security_audit_logs'));
    assert.ok(sql.includes('ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY'));
    assert.ok(sql.includes("CHECK (perfil IN ('AUDITOR', 'GESTOR', 'ADMIN'))"));
    assert.ok(sql.includes('Contratos: leitura restrita a Gestor/Admin'));
    assert.ok(sql.includes('Serviços: leitura restrita a Gestor/Admin'));
  });
});
