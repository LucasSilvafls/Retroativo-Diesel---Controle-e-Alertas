import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  evaluateAndDispatchAnpAlerts,
  evaluateContractAgainstAnp,
  extractLatestAndPrevByScope,
  hasAlreadyDispatched,
  selectMonitorableContracts,
} from '../lib/alertsAutomation';
import type { AlertLogEntry, AlertRecipient } from '../lib/alertsTypes';
import type { SupabaseAnpRow } from '../lib/anpServerUtils';
import { ENTERPRISE_CONTRACTS } from '../lib/contractsData';
import type { ContractConfig } from '../lib/types';

const SAMPLE_ANP_ROWS: SupabaseAnpRow[] = [
  {
    data_inicio_semana: '2026-10-18',
    data_fim_semana: '2026-10-24',
    estado: 'MATO GROSSO DO SUL',
    municipio: 'MATO GROSSO DO SUL (ESTADO)',
    produto: 'OLEO DIESEL S10',
    preco_medio_revenda: 7.31,
  },
  {
    data_inicio_semana: '2026-10-25',
    data_fim_semana: '2026-10-31',
    estado: 'MATO GROSSO DO SUL',
    municipio: 'MATO GROSSO DO SUL (ESTADO)',
    produto: 'OLEO DIESEL S10',
    preco_medio_revenda: 7.36,
  },
  {
    data_inicio_semana: '2026-10-18',
    data_fim_semana: '2026-10-24',
    estado: 'MATO GROSSO DO SUL',
    municipio: 'TRÊS LAGOAS',
    produto: 'OLEO DIESEL S10',
    preco_medio_revenda: 7.34,
  },
  {
    data_inicio_semana: '2026-10-25',
    data_fim_semana: '2026-10-31',
    estado: 'MATO GROSSO DO SUL',
    municipio: 'TRÊS LAGOAS',
    produto: 'OLEO DIESEL S10',
    preco_medio_revenda: 7.38,
  },
];

describe('alertsAutomation (Etapa 3)', () => {
  test('extractLatestAndPrevByScope separa MS e Três Lagoas corretamente', () => {
    const res = extractLatestAndPrevByScope(SAMPLE_ANP_ROWS);
    assert.equal(res.MS.latest?.data_inicio_semana, '2026-10-25');
    assert.equal(res.MS.latest?.preco_medio_revenda, 7.36);
    assert.equal(res.MS.prev?.preco_medio_revenda, 7.31);

    assert.equal(res.TRES_LAGOAS.latest?.data_inicio_semana, '2026-10-25');
    assert.equal(res.TRES_LAGOAS.latest?.preco_medio_revenda, 7.38);
    assert.equal(res.TRES_LAGOAS.prev?.preco_medio_revenda, 7.34);
  });

  test('selectMonitorableContracts filtra contratos SP, encerrados e seed duplicado', () => {
    const seedDuplicate: ContractConfig = {
      ...ENTERPRISE_CONTRACTS[0],
      id: 'sb-seed',
      contractNumber: 'CT-ELDORADO-CASSIANO-2025',
      baseP0: 5.96,
    };
    const customDbContract: ContractConfig = {
      ...ENTERPRISE_CONTRACTS[0],
      id: 'sb-custom',
      contractNumber: 'CT-2026/0099-CUSTOM',
      baseP0: 6.1,
    };

    const selected = selectMonitorableContracts(ENTERPRISE_CONTRACTS, [
      seedDuplicate,
      customDbContract,
    ]);
    const ids = selected.map((c) => c.id);

    assert.ok(ids.includes('ct-eldorado'));
    assert.ok(ids.includes('ct-eldorado-fase2'));
    assert.ok(ids.includes('ct-suzano-ms'));
    assert.ok(ids.includes('sb-custom'));
    assert.ok(!ids.includes('ct-eldorado-fase1'));
    assert.ok(!ids.includes('ct-bracell-sp'));
    assert.ok(!ids.includes('sb-seed'));
  });

  test('evaluateContractAgainstAnp calcula gatilho corretamente para Fase 1 vs Fase 2', () => {
    const tlLatest = SAMPLE_ANP_ROWS[3];
    const eldorado = ENTERPRISE_CONTRACTS.find((c) => c.id === 'ct-eldorado')!;
    const fase2 = ENTERPRISE_CONTRACTS.find((c) => c.id === 'ct-eldorado-fase2')!;

    const evalMain = evaluateContractAgainstAnp(eldorado, tlLatest);
    assert.equal(evalMain.triggered, true);
    assert.equal(evalMain.scope, 'TRES_LAGOAS');
    assert.ok(evalMain.grossPct > 23);

    const evalFase2 = evaluateContractAgainstAnp(fase2, tlLatest);
    assert.equal(evalFase2.triggered, false);
    assert.ok(evalFase2.grossPct < 8);
  });

  test('hasAlreadyDispatched deduplica por semana/contrato/escopo e permite retry em ERRO', () => {
    const history: AlertLogEntry[] = [
      {
        id: '1',
        tipo: 'GATILHO_CONTRATUAL',
        contrato_codigo: 'CT-2023/0488-REV5',
        assunto: 'Gatilho',
        destinatarios: ['a@b.com'],
        total_destinatarios: 1,
        status: 'ENVIADO',
        detalhes: { weekStart: '2026-10-25', scope: 'TRES_LAGOAS' },
        criado_em: '2026-10-26T12:00:00Z',
      },
      {
        id: '2',
        tipo: 'GATILHO_CONTRATUAL',
        contrato_codigo: 'CT-2024/0912-SUZ',
        assunto: 'Gatilho',
        destinatarios: ['a@b.com'],
        total_destinatarios: 1,
        status: 'ERRO',
        detalhes: { weekStart: '2026-10-25', scope: 'MS' },
        criado_em: '2026-10-26T12:00:00Z',
      },
      {
        id: '3',
        tipo: 'RESUMO_ANP',
        contrato_codigo: 'BOLETIM_SEMANAL',
        assunto: 'Resumo',
        destinatarios: ['a@b.com'],
        total_destinatarios: 1,
        status: 'SIMULADO_SEM_SMTP',
        detalhes: { weekStart: '2026-10-25' },
        criado_em: '2026-10-26T12:00:00Z',
      },
    ];

    assert.equal(
      hasAlreadyDispatched(history, {
        tipo: 'GATILHO_CONTRATUAL',
        contratoCodigo: 'CT-2023/0488-REV5',
        weekStart: '2026-10-25',
        scope: 'TRES_LAGOAS',
      }),
      true
    );
    assert.equal(
      hasAlreadyDispatched(history, {
        tipo: 'GATILHO_CONTRATUAL',
        contratoCodigo: 'CT-2023/0488-REV5',
        weekStart: '2026-11-01',
        scope: 'TRES_LAGOAS',
      }),
      false
    );
    assert.equal(
      hasAlreadyDispatched(history, {
        tipo: 'GATILHO_CONTRATUAL',
        contratoCodigo: 'CT-2024/0912-SUZ',
        weekStart: '2026-10-25',
        scope: 'MS',
      }),
      false
    );
    assert.equal(
      hasAlreadyDispatched(history, {
        tipo: 'RESUMO_ANP',
        weekStart: '2026-10-25',
      }),
      true
    );
  });

  test('evaluateAndDispatchAnpAlerts evita duplicidades na segunda execução da mesma semana', async () => {
    const prevSmtp = {
      host: process.env.SMTP_HOST,
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      sbUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    process.env.NEXT_PUBLIC_SUPABASE_URL = '';

    try {
      const recipients: AlertRecipient[] = [
        {
          id: 'r1',
          nome: 'Gestor',
          email: 'gestor@casagrande.com.br',
          receber_gatilho: true,
          receber_resumo_semanal: true,
          ativo: true,
          criado_em: '2026-10-01T00:00:00Z',
        },
      ];

      const monitorable = selectMonitorableContracts(ENTERPRISE_CONTRACTS);

      const firstRun = await evaluateAndDispatchAnpAlerts({
        anpRows: SAMPLE_ANP_ROWS,
        sourceLabel: 'Teste Automático',
        overrideRecipients: recipients,
        overrideHistory: [],
        overrideContracts: monitorable,
      });

      assert.equal(firstRun.contractsEvaluated, 3);
      assert.equal(firstRun.triggeredCount, 2);
      assert.equal(firstRun.dispatchedLogs.length, 3); // 2 gatilhos + 1 resumo semanal
      assert.equal(firstRun.skippedDuplicates.length, 0);

      const secondRun = await evaluateAndDispatchAnpAlerts({
        anpRows: SAMPLE_ANP_ROWS,
        sourceLabel: 'Teste Automático',
        overrideRecipients: recipients,
        overrideHistory: firstRun.dispatchedLogs,
        overrideContracts: monitorable,
      });

      assert.equal(secondRun.dispatchedLogs.length, 0);
      assert.equal(secondRun.skippedDuplicates.length, 3);
    } finally {
      if (prevSmtp.host !== undefined) process.env.SMTP_HOST = prevSmtp.host;
      if (prevSmtp.user !== undefined) process.env.SMTP_USER = prevSmtp.user;
      if (prevSmtp.pass !== undefined) process.env.SMTP_PASS = prevSmtp.pass;
      if (prevSmtp.sbUrl !== undefined) {
        process.env.NEXT_PUBLIC_SUPABASE_URL = prevSmtp.sbUrl;
      }
    }
  });
});
