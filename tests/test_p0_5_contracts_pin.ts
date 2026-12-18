import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, test } from 'node:test';
import { NextRequest } from 'next/server';
import { GET as getContracts, POST as postContracts } from '@/app/api/contracts/route';
import {
  hashAdminPinScrypt,
  resetRateLimitsForTesting,
} from '@/lib/adminSecurity';
import { AUTH_SESSION_COOKIE, issueVerifiedSessionToken } from '@/lib/sessionCrypto';
import { computeTariffMemory, INITIAL_CONTRACTS, type Contract } from '@/lib/contracts-data';
import {
  applyAuditEventsToConfigs,
  getServerAuditLogsSnapshot,
  getServerContractConfigsSnapshot,
  resetServerContractsForTesting,
  syncServerContractsFromSupabase,
  validateAndNormalizeContractInput,
} from '@/lib/contractsServer';

describe('Task P0-5 — Proteção de Contratos no Backend via PIN, Fonte Única, Motor Unificado e Auditoria', () => {
  beforeEach(() => {
    resetRateLimitsForTesting();
    resetServerContractsForTesting();
    delete process.env.ALERT_ADMIN_PIN;
    delete process.env.ALERT_ADMIN_PIN_HASH;
    delete process.env.ADMIN_SESSION_SECRET;
    delete process.env.CONTRACTS_REQUIRE_PIN_FOR_READ;
  });

  test('1. Bloqueia mutações contratuais (update/create/delete/reset) com HTTP 401 sem sessão PIN válida', async () => {
    process.env.ALERT_ADMIN_PIN_HASH = hashAdminPinScrypt('847291');
    process.env.ADMIN_SESSION_SECRET = 'segredo-sessao-contratos-p0-5-teste';

    for (const action of ['update', 'create', 'delete', 'reset']) {
      const req = new NextRequest('http://localhost:3000/api/contracts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          action,
          id: 'ct-eldorado-fase2',
          contract: {
            ...INITIAL_CONTRACTS[0],
            id: 'ct-eldorado-fase2',
            p0: 9.99,
          },
        }),
      });
      const res = await postContracts(req);
      assert.equal(res.status, 401, `Ação "${action}" deveria exigir sessão PIN válida`);
    }
  });

  test('2. Validação determinística server-side rejeita parâmetros negativos, absurdos ou datas invertidas com HTTP 400', async () => {
    process.env.AUTH_SESSION_SECRET = 'segredo-sessao-contratos-p0-5-teste';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const session = await issueVerifiedSessionToken({
      sub: 'admin-p0-5',
      email: 'admin@casagrande.com.br',
      nome: 'Diretoria Financeira',
      role: 'ADMIN',
      canExport: true,
    });

    assert.equal(
      validateAndNormalizeContractInput({
        client: 'Cliente Teste',
        code: 'CT-01',
        phase: 'Fase 1',
        p0: -5,
        w: 0.37,
        th: 0.08,
        prancha: 8.5,
        plat: 6.1,
      }).ok,
      false
    );
    assert.equal(
      validateAndNormalizeContractInput({
        client: 'Cliente Teste',
        code: 'CT-01',
        phase: 'Fase 1',
        p0: 55,
        w: 0.37,
        th: 0.08,
        prancha: 8.5,
        plat: 6.1,
      }).ok,
      false
    );
    assert.equal(
      validateAndNormalizeContractInput({
        client: 'Cliente Teste',
        code: 'CT-01',
        phase: 'Fase 1',
        p0: 5.96,
        w: 1.5,
        th: 0.08,
        prancha: 8.5,
        plat: 6.1,
      }).ok,
      false
    );
    assert.equal(
      validateAndNormalizeContractInput({
        client: 'Cliente Teste',
        code: 'CT-01',
        phase: 'Fase 1',
        vigStart: '2026-08-10',
        vigEnd: '2026-07-01',
        p0: 5.96,
        w: 0.37,
        th: 0.08,
        prancha: 8.5,
        plat: 6.1,
      }).ok,
      false
    );

    const badReq = new NextRequest('http://localhost:3000/api/contracts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        cookie: `${AUTH_SESSION_COOKIE}=${session.token}`,
      },
      body: JSON.stringify({
        action: 'update',
        contract: {
          id: 'ct-eldorado-fase2',
          client: 'Eldorado Brasil',
          code: 'CT-2023/0488-REV5',
          phase: 'Fase 2',
          p0: 0,
          w: 0.3702,
          th: 0.08,
          prancha: 9.37,
          plat: 6.63,
        },
      }),
    });
    const badRes = await postContracts(badReq);
    assert.equal(badRes.status, 400);
  });

  test('3. Sessão 2FA autorizada persiste mutações na fonte única (compartilhada com alertas) e grava trilha de auditoria com IP e diff', async () => {
    process.env.AUTH_SESSION_SECRET = 'segredo-sessao-contratos-p0-5-teste';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const issued = await issueVerifiedSessionToken({
      sub: 'admin-p0-5',
      email: 'diretoria@casagrande.com.br',
      nome: 'Diretoria Financeira',
      role: 'ADMIN',
      canExport: true,
    });
    const cookiePair = `${AUTH_SESSION_COOKIE}=${issued.token}`;

    const initialTarget = getServerContractConfigsSnapshot()[0];
    assert.ok(initialTarget?.id);
    const originalP0 = initialTarget.baseP0;

    // Atualização autorizada de parâmetros contratuais
    const updateReq = new NextRequest('http://localhost:3000/api/contracts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        'x-forwarded-for': '198.51.100.77',
        'user-agent': 'AuditTestSuite/1.0',
        cookie: cookiePair,
      },
      body: JSON.stringify({
        action: 'update',
        operador: 'Diretoria Financeira',
        contract: {
          id: initialTarget.id,
          client: initialTarget.client,
          code: initialTarget.contractNumber,
          shortCode: initialTarget.shortName || 'CT-AUDIT',
          phase: initialTarget.phaseName || 'Fase Auditada',
          vigStart: '2026-07-04',
          vigEnd: '',
          isVigenciaAtiva: true,
          p0: 6.45,
          p0Date: '15/07/2026',
          w: 0.385,
          th: 0.075,
          triggerType: 'PONDERADO',
          prancha: 9.85,
          plat: 6.95,
          fleetCount: 20,
          monthlyKmPrancha: 45000,
          monthlyKmPlat: 30000,
        },
      }),
    });

    const updateRes = await postContracts(updateReq);
    assert.equal(updateRes.status, 200);
    const updateJson = await updateRes.json();
    assert.equal(updateJson.success, true);
    assert.equal(updateJson.contract.p0, 6.45);
    assert.equal(updateJson.contract.triggerType, 'PONDERADO');

    // Verifica que a fonte única no servidor (consumida por alertsAutomation) foi atualizada
    const afterConfigs = getServerContractConfigsSnapshot();
    const updatedServerCfg = afterConfigs.find((c) => c.id === initialTarget.id);
    assert.equal(updatedServerCfg?.baseP0, 6.45);
    assert.equal(updatedServerCfg?.triggerType, 'PONDERADO');

    // Verifica trilha de auditoria append-only
    const logs = getServerAuditLogsSnapshot();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].acao, 'ATUALIZAR_PARAMETROS');
    assert.equal(logs[0].operador, 'Diretoria Financeira (diretoria@casagrande.com.br)');
    assert.equal(logs[0].ip_origem, '198.51.100.77');
    assert.equal(logs[0].user_agent, 'AuditTestSuite/1.0');
    assert.equal((logs[0].valores_anteriores as Record<string, unknown>)?.baseP0, originalP0);
    assert.equal((logs[0].valores_novos as Record<string, unknown>)?.baseP0, 6.45);
    assert.ok(logs[0].criado_em);
  });

  test('4. Acesso sem sessão retorna 401; perfil AUDITOR recebe dados mascarados e ADMIN vê valores reais', async () => {
    process.env.AUTH_SESSION_SECRET = 'segredo-sessao-contratos-p0-5-teste';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const unauthRes = await getContracts(new NextRequest('http://localhost:3000/api/contracts'));
    assert.equal(unauthRes.status, 401);

    const auditorSession = await issueVerifiedSessionToken({
      sub: 'auditor-p0-5',
      email: 'auditor@casagrande.com.br',
      nome: 'Auditor',
      role: 'AUDITOR',
      canExport: false,
    });
    const auditorRes = await getContracts(
      new NextRequest('http://localhost:3000/api/contracts', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${auditorSession.token}` },
      })
    );
    const auditorData = await auditorRes.json();
    assert.equal(auditorData.masked, true);
    assert.ok(
      auditorData.contracts.every((c: Contract) => c.client.startsWith('Cliente Sigiloso #') && c.p0 === 0),
      'Dados contratuais e tarifários devem estar mascarados/travados para AUDITOR'
    );

    const adminSession = await issueVerifiedSessionToken({
      sub: 'admin-p0-5',
      email: 'admin@casagrande.com.br',
      nome: 'Admin',
      role: 'ADMIN',
      canExport: true,
    });
    const authRes = await getContracts(
      new NextRequest('http://localhost:3000/api/contracts', {
        headers: { cookie: `${AUTH_SESSION_COOKIE}=${adminSession.token}` },
      })
    );
    const authData = await authRes.json();
    assert.equal(authData.authenticated, true);
    assert.equal(authData.masked, false);
    assert.ok(
      authData.contracts.some((c: Contract) => !c.client.startsWith('Cliente Sigiloso #') && c.p0 > 0),
      'Dados comerciais reais devem ser exibidos quando autenticado como ADMIN'
    );
  });

  test('5. Motor paramétrico unificado computeTariffMemory suporta triggerType (BRUTO vs PONDERADO) e customMultiplier', () => {
    const baseContract: Contract = {
      ...INITIAL_CONTRACTS[0],
      p0: 5.96,
      w: 0.3702,
      th: 0.08,
      prancha: 8.62,
      plat: 6.1,
    };

    // P1 = 6.50 -> Variação bruta +9.06% (>= 8%), impacto ponderado +3.35% (< 8%)
    const calcBruto = computeTariffMemory({ ...baseContract, triggerType: 'BRUTO' }, 6.5);
    const calcPonderado = computeTariffMemory({ ...baseContract, triggerType: 'PONDERADO' }, 6.5);
    assert.equal(calcBruto.trig, true, 'Gatilho BRUTO deve disparar com +9.06% >= 8%');
    assert.equal(calcPonderado.trig, false, 'Gatilho PONDERADO não deve disparar com +3.35% < 8%');

    // customMultiplier homologado (ex.: 1.0872 -> Prancha 9.37 e Plataforma 6.63)
    const calcCustom = computeTariffMemory(
      { ...baseContract, triggerType: 'BRUTO', customMultiplier: 1.0872 },
      7.26
    );
    assert.equal(calcCustom.mult, 1.0872);
    assert.equal(calcCustom.rp, 9.37);
    assert.equal(calcCustom.rl, 6.63);
    assert.equal(calcCustom.trig, true);
  });

  test('6. Bundle cliente ativo não importa carteira comercial estática (contractsData)', () => {
    const rootDir = path.resolve(process.cwd());
    const activeClientFiles = [
      'components/WorkspaceApp.tsx',
      'components/ContractsView.tsx',
      'components/AlertsView.tsx',
      'lib/storage.ts',
      'lib/contracts-data.ts',
    ];

    for (const rel of activeClientFiles) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      assert.equal(
        /from\s+['"][^'"]*contractsData['"]/.test(content),
        false,
        `O módulo cliente ${rel} não deve importar contractsData diretamente`
      );
    }
  });

  test('7. Persistência em Supabase: cold start reconstrói atualizações, criações e exclusões a partir de contratos_auditoria', async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevFetch = globalThis.fetch;

    const fakeAuditRows: Array<Record<string, unknown>> = [];

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock-project.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
    process.env.ALERT_ADMIN_PIN_HASH = hashAdminPinScrypt('847291');
    process.env.ADMIN_SESSION_SECRET = 'segredo-sessao-contratos-p0-5-teste';

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/contratos_auditoria')) {
        if ((init?.method || 'GET').toUpperCase() === 'POST') {
          const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
          fakeAuditRows.unshift(body);
          return new Response('', { status: 201 });
        }
        return new Response(JSON.stringify(fakeAuditRows), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/rest/v1/perfis_usuario')) {
        return new Response(
          JSON.stringify({
            id: 'admin-cold-start',
            nome: 'Admin Teste',
            email: 'admin@casagrande.com.br',
            cargo: 'Admin',
            perfil: 'ADMIN',
            ativo: true,
            pode_exportar: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/rest/v1/security_audit_logs')) {
        return new Response('', { status: 201 });
      }
      if (urlStr.includes('/rest/v1/contratos?')) {
        return new Response('', { status: 204 });
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    try {
      process.env.AUTH_SESSION_SECRET = 'segredo-sessao-contratos-p0-5-teste';
      const session = await issueVerifiedSessionToken({
        sub: 'admin-cold-start',
        email: 'admin@casagrande.com.br',
        nome: 'Admin Teste',
        role: 'ADMIN',
        canExport: true,
      });

      // 1) Atualiza P0 do contrato Eldorado Fase 2
      const updateReq = new NextRequest('http://localhost:3000/api/contracts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `${AUTH_SESSION_COOKIE}=${session.token}`,
        },
        body: JSON.stringify({
          action: 'update',
          operador: 'Admin Teste',
          contract: {
            id: 'ct-eldorado-fase2',
            client: 'Eldorado Brasil Celulose',
            code: 'CT-2023/0488-REV5 (Fase 2)',
            shortCode: 'Eldorado (Fase 2)',
            phase: 'Fase 2 - Pós-Repactuação',
            vigStart: '2026-07-04',
            vigEnd: '',
            isVigenciaAtiva: true,
            p0: 8.15,
            p0Date: '03/07/2026',
            w: 0.3702,
            th: 0.08,
            triggerType: 'BRUTO',
            prancha: 10.5,
            plat: 6.63,
            fleetCount: 18,
            monthlyKmPrancha: 42000,
            monthlyKmPlat: 28000,
          },
        }),
      });
      const updateRes = await postContracts(updateReq);
      assert.equal(updateRes.status, 200);

      // 2) Cria um novo contrato
      const createReq = new NextRequest('http://localhost:3000/api/contracts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `${AUTH_SESSION_COOKIE}=${session.token}`,
        },
        body: JSON.stringify({
          action: 'create',
          operador: 'Admin Teste',
          contract: {
            id: 'ct-novo-persistido',
            code: 'CT-2026/9999',
            shortCode: 'CT-9999',
            client: 'Cliente Persistido S.A.',
            phase: 'Fase Única 2026',
            vigStart: '2026-01-01',
            vigEnd: '',
            isVigenciaAtiva: true,
            p0: 6.45,
            p0Date: '01/01/2026',
            w: 0.3702,
            th: 0.08,
            triggerType: 'BRUTO',
            prancha: 8.62,
            plat: 6.1,
            fleetCount: 12,
            monthlyKmPrancha: 30000,
            monthlyKmPlat: 20000,
          },
        }),
      });
      const createRes = await postContracts(createReq);
      assert.equal(createRes.status, 200);

      // 3) Simula cold start em outra instância serverless (zera memória)
      resetServerContractsForTesting();
      const beforeSync = getServerContractConfigsSnapshot();
      assert.equal(beforeSync.some((c) => c.id === 'ct-novo-persistido'), false);

      // 4) GET /api/contracts autenticado deve reconstruir tudo do Supabase
      const getRes = await getContracts(
        new NextRequest('http://localhost:3000/api/contracts', {
          headers: { cookie: `${AUTH_SESSION_COOKIE}=${session.token}` },
        })
      );
      assert.equal(getRes.status, 200);
      const payload = (await getRes.json()) as {
        success: boolean;
        contracts: Contract[];
      };
      assert.equal(payload.success, true);
      const novo = payload.contracts.find((c) => c.id === 'ct-novo-persistido');
      const fase2 = payload.contracts.find((c) => c.id === 'ct-eldorado-fase2');
      assert.ok(novo, 'Contrato criado deve sobreviver ao cold start via Supabase');
      assert.equal(novo?.p0, 6.45);
      assert.equal(fase2?.p0, 8.15);
      assert.equal(fase2?.prancha, 10.5);

      // 5) Verifica applyAuditEventsToConfigs com RESTAURAR_PADRAO e EXCLUIR_CONTRATO
      const syncResult = await syncServerContractsFromSupabase();
      assert.equal(syncResult.loadedFromDb, true);
      const afterDelete = applyAuditEventsToConfigs(getServerContractConfigsSnapshot(), [
        {
          contrato_id: 'ct-novo-persistido',
          acao: 'EXCLUIR_CONTRATO',
          valores_anteriores: null,
          valores_novos: null,
        },
      ]);
      assert.equal(afterDelete.some((c) => c.id === 'ct-novo-persistido'), false);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    }
  });
});
