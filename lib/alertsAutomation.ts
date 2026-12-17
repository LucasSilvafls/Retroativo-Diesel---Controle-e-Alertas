import {
  deliverAndLogAlert,
  fetchAlertsFromSupabase,
  getSupabaseServerConfig,
} from './alertsServer';
import type { AlertLogEntry, AlertRecipient } from './alertsTypes';
import { formatPeriodFromIso, resolveRowScope, type SupabaseAnpRow } from './anpServerUtils';
import {
  computeTariffMemory,
  formatBrl,
  formatDec,
  formatIsoDateBr,
  formatSignedPct,
} from './contracts-data';
import { loadServerContractConfigsSnapshot } from './contractsServer';
import type { AnpScope, ContractConfig } from './types';
import { contractConfigToUiContract } from './ui-adapters';

export interface EvaluatedContractAlert {
  contractId: string;
  contractCode: string;
  client: string;
  phase: string;
  scope: AnpScope;
  scopeLabel: string;
  weekStart: string;
  weekEnd: string;
  collectionDate: string;
  p0: number;
  p1: number;
  grossPct: number;
  netPct: number;
  thPct: number;
  mult: number;
  rp: number;
  rl: number;
  prancha: number;
  plat: number;
  triggered: boolean;
}

export interface AutoAlertDispatchSummary {
  evaluatedAt: string;
  supabaseTablesReady: boolean;
  latestWeeks: {
    MS?: { weekStart: string; weekEnd: string; price: number; prevPrice?: number };
    TRES_LAGOAS?: { weekStart: string; weekEnd: string; price: number; prevPrice?: number };
  };
  contractsEvaluated: number;
  triggeredCount: number;
  dispatchedLogs: AlertLogEntry[];
  skippedDuplicates: string[];
  skippedReason?: string;
  errors: string[];
}

interface SupabaseContractJoinedRow {
  id: string;
  codigo_contrato: string;
  objeto?: string | null;
  estado_anp?: string | null;
  peso_diesel: number;
  percentual_gatilho: number;
  preco_base_p0: number;
  data_base_p0: string;
  ativo: boolean;
  clientes?: {
    nome_fantasia?: string | null;
    razao_social?: string | null;
  } | null;
  servicos_contrato?: Array<{
    nome_servico?: string | null;
    tarifa_vigente?: number | null;
  }> | null;
}

export function getScopeDisplayLabel(scope: AnpScope): string {
  return scope === 'TRES_LAGOAS' ? 'Três Lagoas / MS' : 'Mato Grosso do Sul (MS)';
}

/**
 * Verifica se um alerta equivalente já foi registrado com sucesso ou simulação
 * para evitar disparos duplicados na mesma semana ANP entre execuções do cron.
 */
export function hasAlreadyDispatched(
  history: AlertLogEntry[],
  params:
    | {
        tipo: 'GATILHO_CONTRATUAL';
        contratoCodigo: string;
        weekStart: string;
        scope: AnpScope;
      }
    | {
        tipo: 'RESUMO_ANP';
        weekStart: string;
      }
): boolean {
  return history.some((entry) => {
    if (entry.status !== 'ENVIADO' && entry.status !== 'SIMULADO_SEM_SMTP') {
      return false;
    }
    if (entry.tipo !== params.tipo) return false;

    const details = (entry.detalhes || {}) as Record<string, unknown>;
    const loggedWeekStart =
      typeof details.weekStart === 'string' ? details.weekStart : undefined;

    if (params.tipo === 'RESUMO_ANP') {
      return loggedWeekStart === params.weekStart;
    }

    const sameContract =
      (entry.contrato_codigo || '').trim() === params.contratoCodigo.trim();
    const loggedScope = typeof details.scope === 'string' ? details.scope : undefined;
    return (
      sameContract &&
      loggedWeekStart === params.weekStart &&
      (!loggedScope || loggedScope === params.scope)
    );
  });
}

/**
 * Extrai a semana mais recente e a imediatamente anterior para cada praça ANP (MS e Três Lagoas).
 */
export function extractLatestAndPrevByScope(rows: SupabaseAnpRow[]): {
  MS: { latest?: SupabaseAnpRow; prev?: SupabaseAnpRow };
  TRES_LAGOAS: { latest?: SupabaseAnpRow; prev?: SupabaseAnpRow };
} {
  const sorted = [...rows].sort((a, b) =>
    String(b.data_inicio_semana || '').localeCompare(String(a.data_inicio_semana || ''))
  );

  const msRows = sorted.filter((r) => resolveRowScope(r) === 'MS');
  const tlRows = sorted.filter((r) => resolveRowScope(r) === 'TRES_LAGOAS');

  return {
    MS: { latest: msRows[0], prev: msRows[1] },
    TRES_LAGOAS: { latest: tlRows[0], prev: tlRows[1] },
  };
}

/**
 * Constrói a lista de contratos ativos elegíveis para monitoramento ANP em MS / Três Lagoas.
 */
export function selectMonitorableContracts(
  configs: ContractConfig[],
  dbContracts: ContractConfig[] = []
): ContractConfig[] {
  const baseEligible = configs.filter((cfg) => {
    if (cfg.isVigenciaAtiva === false) return false;
    if (cfg.status === 'Encerrado / Fase Concluída') return false;
    const sourceUpper = (cfg.anpSource || '').toUpperCase();
    if (sourceUpper.includes('ANP SP') || sourceUpper.includes('SÃO PAULO')) {
      return false;
    }
    return true;
  });

  const merged = [...baseEligible];
  const existingCodes = new Set(baseEligible.map((c) => c.contractNumber.trim().toUpperCase()));

  for (const dbCfg of dbContracts) {
    const codeUpper = dbCfg.contractNumber.trim().toUpperCase();
    if (existingCodes.has(codeUpper)) continue;

    // Evita duplicidade com o contrato-semente legado CT-ELDORADO-CASSIANO-2025 quando não alterado
    const isUnmodifiedEldoradoSeed =
      codeUpper === 'CT-ELDORADO-CASSIANO-2025' &&
      Math.abs(dbCfg.baseP0 - 5.96) < 0.001 &&
      baseEligible.some((c) => c.id === 'ct-eldorado');

    if (!isUnmodifiedEldoradoSeed) {
      merged.push(dbCfg);
      existingCodes.add(codeUpper);
    }
  }

  return merged;
}

export function evaluateContractAgainstAnp(
  cfg: ContractConfig,
  latestRow: SupabaseAnpRow
): EvaluatedContractAlert {
  const uiContract = contractConfigToUiContract(cfg);
  const scope: AnpScope = cfg.defaultAnpScope === 'MS' ? 'MS' : 'TRES_LAGOAS';
  const p1 = Number(latestRow.preco_medio_revenda);
  const calc = computeTariffMemory(uiContract, p1);
  const weekStart = String(latestRow.data_inicio_semana || '').slice(0, 10);
  const weekEnd = String(latestRow.data_fim_semana || weekStart).slice(0, 10);

  return {
    contractId: uiContract.id,
    contractCode: uiContract.code,
    client: uiContract.client,
    phase: uiContract.phase,
    scope,
    scopeLabel: getScopeDisplayLabel(scope),
    weekStart,
    weekEnd,
    collectionDate: formatIsoDateBr(weekEnd) || weekEnd,
    p0: uiContract.p0,
    p1,
    grossPct: calc.grossPct,
    netPct: calc.netPct,
    thPct: calc.thPct,
    mult: calc.mult,
    rp: calc.rp,
    rl: calc.rl,
    prancha: uiContract.prancha,
    plat: uiContract.plat,
    triggered: calc.trig,
  };
}

function buildTriggerEmailContent(ev: EvaluatedContractAlert, dashboardUrl: string) {
  const subject = `[Gatilho Automático] ${ev.client} · ${ev.contractCode} (${formatSignedPct(ev.grossPct, 2)})`;
  const periodLabel = formatPeriodFromIso(ev.weekStart, ev.weekEnd);
  const message = [
    `Alerta automático gerado após a atualização oficial da ANP (${periodLabel}).`,
    ``,
    `• Contrato: ${ev.contractCode} (${ev.phase})`,
    `• Praça ANP: ${ev.scopeLabel}`,
    `• Preço Base (P0): ${formatBrl(ev.p0)}/L`,
    `• Preço Atual ANP (P1): ${formatBrl(ev.p1)}/L`,
    `• Variação Acumulada (ΔD): ${formatSignedPct(ev.grossPct, 2)} (Gatilho ≥ +${formatDec(ev.thPct, 1)}%)`,
    `• Repasse Proporcional: ${formatSignedPct(ev.netPct, 2)} (Fator ×${formatDec(ev.mult, 4)})`,
    `• Tarifa Prancha: ${formatBrl(ev.prancha)}/km → ${formatBrl(ev.rp)}/km`,
    `• Tarifa Plataforma: ${formatBrl(ev.plat)}/km → ${formatBrl(ev.rl)}/km`,
    ``,
    `Acesse o painel completo: ${dashboardUrl}`,
  ].join('\n');

  return { subject, message };
}

function buildWeeklySummaryEmailContent(params: {
  msLatest?: SupabaseAnpRow;
  msPrev?: SupabaseAnpRow;
  tlLatest?: SupabaseAnpRow;
  tlPrev?: SupabaseAnpRow;
  evaluations: EvaluatedContractAlert[];
  dashboardUrl: string;
}) {
  const refRow = params.tlLatest || params.msLatest;
  const weekStart = String(refRow?.data_inicio_semana || '').slice(0, 10);
  const weekEnd = String(refRow?.data_fim_semana || weekStart).slice(0, 10);
  const periodLabel = formatPeriodFromIso(weekStart, weekEnd);

  const tlPrice = params.tlLatest ? Number(params.tlLatest.preco_medio_revenda) : null;
  const msPrice = params.msLatest ? Number(params.msLatest.preco_medio_revenda) : null;

  const tlWoW =
    params.tlLatest && params.tlPrev && Number(params.tlPrev.preco_medio_revenda) > 0
      ? ((Number(params.tlLatest.preco_medio_revenda) -
          Number(params.tlPrev.preco_medio_revenda)) /
          Number(params.tlPrev.preco_medio_revenda)) *
        100
      : null;

  const msWoW =
    params.msLatest && params.msPrev && Number(params.msPrev.preco_medio_revenda) > 0
      ? ((Number(params.msLatest.preco_medio_revenda) -
          Number(params.msPrev.preco_medio_revenda)) /
          Number(params.msPrev.preco_medio_revenda)) *
        100
      : null;

  const headerPrice = tlPrice !== null ? `${formatBrl(tlPrice)}/L` : msPrice !== null ? `${formatBrl(msPrice)}/L` : '—';
  const subject = `[Boletim Semanal ANP] Diesel S-10 ${periodLabel} · TL ${headerPrice}`;

  const lines = [
    `Resumo semanal automático da pesquisa oficial de combustíveis da ANP (${periodLabel}):`,
    ``,
  ];

  if (tlPrice !== null) {
    lines.push(
      `• Três Lagoas (MS): ${formatBrl(tlPrice)}/L${tlWoW !== null ? ` (${formatSignedPct(tlWoW, 2)} vs. semana anterior)` : ''}`
    );
  }
  if (msPrice !== null) {
    lines.push(
      `• Mato Grosso do Sul (Estado): ${formatBrl(msPrice)}/L${msWoW !== null ? ` (${formatSignedPct(msWoW, 2)} vs. semana anterior)` : ''}`
    );
  }

  if (params.evaluations.length > 0) {
    lines.push(``, `Monitoramento dos contratos ativos:`);
    for (const ev of params.evaluations) {
      const flag = ev.triggered ? '🚨 GATILHO ATINGIDO' : 'Em conformidade';
      lines.push(
        `• ${ev.client} (${ev.contractCode}): P0 ${formatBrl(ev.p0)} → ${formatBrl(ev.p1)} (${formatSignedPct(ev.grossPct, 2)}) · ${flag}`
      );
    }
  }

  lines.push(``, `Painel executivo: ${params.dashboardUrl}`);

  return { subject, message: lines.join('\n'), weekStart, weekEnd };
}

async function fetchActiveMsContractsFromSupabase(): Promise<ContractConfig[]> {
  const sb = getSupabaseServerConfig();
  if (!sb.configured) return [];

  try {
    const url =
      `${sb.url}/rest/v1/contratos` +
      `?select=id,codigo_contrato,objeto,estado_anp,peso_diesel,percentual_gatilho,preco_base_p0,data_base_p0,ativo,clientes(nome_fantasia,razao_social),servicos_contrato(nome_servico,tarifa_vigente)` +
      `&ativo=eq.true&estado_anp=eq.MS`;

    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
      },
      cache: 'no-store',
    });

    if (!resp.ok) return [];
    const rows = (await resp.json().catch(() => [])) as SupabaseContractJoinedRow[];
    if (!Array.isArray(rows)) return [];

    return rows.map((row) => {
      const clientName =
        row.clientes?.nome_fantasia ||
        row.clientes?.razao_social ||
        'Cliente Contratual';
      const pranchaSvc = row.servicos_contrato?.find((s) =>
        (s.nome_servico || '').toLowerCase().includes('prancha')
      );
      const platSvc = row.servicos_contrato?.find((s) =>
        (s.nome_servico || '').toLowerCase().includes('plataforma')
      );
      const thRaw = Number(row.percentual_gatilho || 8);
      const triggerThreshold = thRaw > 1 ? thRaw / 100 : thRaw;

      return {
        id: `sb-${row.id}`,
        contractNumber: row.codigo_contrato,
        client: clientName,
        shortName: clientName.split(' ')[0],
        phaseName: 'Ciclo Vigente (Supabase)',
        startDate: '01/01/2026',
        endDate: '',
        isVigenciaAtiva: true,
        segment: row.objeto || 'Logística Florestal',
        location: 'Mato Grosso do Sul / MS',
        defaultAnpScope: 'MS',
        status: 'Ativo & Operacional',
        baseP0: Number(row.preco_base_p0),
        baseDate: String(row.data_base_p0 || '2026-01-01'),
        currentP1: Number(row.preco_base_p0),
        currentDate: '',
        anpSource: 'ANP MS Oficial 2026',
        dieselWeight: Number(row.peso_diesel || 0.3702),
        triggerThreshold,
        tariffs: {
          prancha: {
            id: 'prancha',
            name: 'Transporte Prancha',
            description: 'Tarifa Base Supabase',
            baseRate: Number(pranchaSvc?.tarifa_vigente || 8.62),
          },
          plataforma: {
            id: 'plataforma',
            name: 'Transporte Plataforma',
            description: 'Tarifa Base Supabase',
            baseRate: Number(platSvc?.tarifa_vigente || 6.1),
          },
        },
      } satisfies ContractConfig;
    });
  } catch {
    return [];
  }
}

async function fetchLatestAnpRowsFromSupabase(): Promise<SupabaseAnpRow[]> {
  const sb = getSupabaseServerConfig();
  if (!sb.configured) return [];

  try {
    const resp = await fetch(
      `${sb.url}/rest/v1/historico_anp?select=*&data_inicio_semana=gte.2026-01-01&order=data_inicio_semana.desc&limit=40`,
      {
        method: 'GET',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
        },
        cache: 'no-store',
      }
    );
    if (!resp.ok) return [];
    const rows = (await resp.json().catch(() => [])) as SupabaseAnpRow[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function evaluateAndDispatchAnpAlerts(options?: {
  anpRows?: SupabaseAnpRow[];
  sourceLabel?: string;
  overrideRecipients?: AlertRecipient[];
  overrideHistory?: AlertLogEntry[];
  overrideContracts?: ContractConfig[];
}): Promise<AutoAlertDispatchSummary> {
  const sourceLabel = options?.sourceLabel || 'Cron Automático ANP';
  const evaluatedAt = new Date().toISOString();
  const dashboardUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'https://retroativo-automatico.vercel.app');

  const anpRows =
    options?.anpRows && options.anpRows.length > 0
      ? options.anpRows
      : await fetchLatestAnpRowsFromSupabase();

  if (anpRows.length === 0) {
    return {
      evaluatedAt,
      supabaseTablesReady: false,
      latestWeeks: {},
      contractsEvaluated: 0,
      triggeredCount: 0,
      dispatchedLogs: [],
      skippedDuplicates: [],
      skippedReason: 'Nenhuma série ANP disponível para avaliação.',
      errors: [],
    };
  }

  const byScope = extractLatestAndPrevByScope(anpRows);
  const latestWeeks: AutoAlertDispatchSummary['latestWeeks'] = {
    MS: byScope.MS.latest
      ? {
          weekStart: String(byScope.MS.latest.data_inicio_semana).slice(0, 10),
          weekEnd: String(byScope.MS.latest.data_fim_semana).slice(0, 10),
          price: Number(byScope.MS.latest.preco_medio_revenda),
          prevPrice: byScope.MS.prev
            ? Number(byScope.MS.prev.preco_medio_revenda)
            : undefined,
        }
      : undefined,
    TRES_LAGOAS: byScope.TRES_LAGOAS.latest
      ? {
          weekStart: String(byScope.TRES_LAGOAS.latest.data_inicio_semana).slice(0, 10),
          weekEnd: String(byScope.TRES_LAGOAS.latest.data_fim_semana).slice(0, 10),
          price: Number(byScope.TRES_LAGOAS.latest.preco_medio_revenda),
          prevPrice: byScope.TRES_LAGOAS.prev
            ? Number(byScope.TRES_LAGOAS.prev.preco_medio_revenda)
            : undefined,
        }
      : undefined,
  };

  const alertsState =
    options?.overrideRecipients && options?.overrideHistory
      ? {
          configured: true,
          tablesReady: true,
          recipients: options.overrideRecipients,
          history: options.overrideHistory,
        }
      : await fetchAlertsFromSupabase(100);

  if (!alertsState.configured || !alertsState.tablesReady) {
    return {
      evaluatedAt,
      supabaseTablesReady: false,
      latestWeeks,
      contractsEvaluated: 0,
      triggeredCount: 0,
      dispatchedLogs: [],
      skippedDuplicates: [],
      skippedReason:
        'Tabelas de alertas (database/07_alertas_email.sql) ainda não estão prontas no Supabase.',
      errors: alertsState.error ? [alertsState.error] : [],
    };
  }

  const dbContracts = options?.overrideContracts
    ? []
    : await fetchActiveMsContractsFromSupabase();
  const contracts = selectMonitorableContracts(
    options?.overrideContracts ?? (await loadServerContractConfigsSnapshot()),
    dbContracts
  );

  const evaluations: EvaluatedContractAlert[] = [];
  for (const cfg of contracts) {
    const preferredScope: AnpScope = cfg.defaultAnpScope === 'MS' ? 'MS' : 'TRES_LAGOAS';
    const row =
      preferredScope === 'TRES_LAGOAS'
        ? byScope.TRES_LAGOAS.latest || byScope.MS.latest
        : byScope.MS.latest || byScope.TRES_LAGOAS.latest;

    if (!row) continue;
    evaluations.push(evaluateContractAgainstAnp(cfg, row));
  }

  const triggeredEvals = evaluations.filter((ev) => ev.triggered);

  const triggerEmails = Array.from(
    new Set(
      alertsState.recipients
        .filter((r) => r.ativo && r.receber_gatilho)
        .map((r) => r.email.trim().toLowerCase())
    )
  );

  const summaryEmails = Array.from(
    new Set(
      alertsState.recipients
        .filter((r) => r.ativo && r.receber_resumo_semanal)
        .map((r) => r.email.trim().toLowerCase())
    )
  );

  const dispatchedLogs: AlertLogEntry[] = [];
  const skippedDuplicates: string[] = [];
  const errors: string[] = [];
  const historySnapshot = [...alertsState.history];

  // 1. Disparar alertas de gatilho contratual (idempotente por contrato + semana + praça)
  if (triggerEmails.length > 0) {
    for (const ev of triggeredEvals) {
      const alreadySent = hasAlreadyDispatched(historySnapshot, {
        tipo: 'GATILHO_CONTRATUAL',
        contratoCodigo: ev.contractCode,
        weekStart: ev.weekStart,
        scope: ev.scope,
      });

      if (alreadySent) {
        skippedDuplicates.push(`GATILHO:${ev.contractCode}:${ev.weekStart}:${ev.scope}`);
        continue;
      }

      const { subject, message } = buildTriggerEmailContent(ev, dashboardUrl);
      const delivery = await deliverAndLogAlert({
        tipo: 'GATILHO_CONTRATUAL',
        contratoCodigo: ev.contractCode,
        cliente: ev.client,
        pracaAnp: ev.scopeLabel,
        assunto: subject,
        mensagem: message,
        disparadoPor: sourceLabel,
        recipientEmails: triggerEmails,
        details: {
          automated: true,
          weekStart: ev.weekStart,
          weekEnd: ev.weekEnd,
          scope: ev.scope,
          p0: ev.p0,
          p1: ev.p1,
          grossPct: Number(ev.grossPct.toFixed(2)),
          netPct: Number(ev.netPct.toFixed(2)),
          trig: true,
        },
      });

      dispatchedLogs.push(delivery.log);
      historySnapshot.unshift(delivery.log);
      if (delivery.status === 'ERRO' && delivery.errorMsg) {
        errors.push(`${ev.contractCode}: ${delivery.errorMsg}`);
      }
    }
  }

  // 2. Disparar boletim semanal ANP para inscritos em resumo semanal (1x por semana)
  if (summaryEmails.length > 0 && (byScope.TRES_LAGOAS.latest || byScope.MS.latest)) {
    const summaryContent = buildWeeklySummaryEmailContent({
      msLatest: byScope.MS.latest,
      msPrev: byScope.MS.prev,
      tlLatest: byScope.TRES_LAGOAS.latest,
      tlPrev: byScope.TRES_LAGOAS.prev,
      evaluations,
      dashboardUrl,
    });

    if (summaryContent.weekStart) {
      const alreadySentSummary = hasAlreadyDispatched(historySnapshot, {
        tipo: 'RESUMO_ANP',
        weekStart: summaryContent.weekStart,
      });

      if (alreadySentSummary) {
        skippedDuplicates.push(`RESUMO_ANP:${summaryContent.weekStart}`);
      } else {
        const delivery = await deliverAndLogAlert({
          tipo: 'RESUMO_ANP',
          contratoCodigo: 'BOLETIM_SEMANAL',
          cliente: 'Casagrande Gestão Contratual',
          pracaAnp: 'Três Lagoas & MS',
          assunto: summaryContent.subject,
          mensagem: summaryContent.message,
          disparadoPor: sourceLabel,
          recipientEmails: summaryEmails,
          details: {
            automated: true,
            weekStart: summaryContent.weekStart,
            weekEnd: summaryContent.weekEnd,
            msPrice: byScope.MS.latest?.preco_medio_revenda ?? null,
            tlPrice: byScope.TRES_LAGOAS.latest?.preco_medio_revenda ?? null,
            triggeredContracts: triggeredEvals.map((e) => e.contractCode),
          },
        });

        dispatchedLogs.push(delivery.log);
        historySnapshot.unshift(delivery.log);
        if (delivery.status === 'ERRO' && delivery.errorMsg) {
          errors.push(`RESUMO_ANP: ${delivery.errorMsg}`);
        }
      }
    }
  }

  const skippedReason =
    triggerEmails.length === 0 && summaryEmails.length === 0
      ? 'Nenhum destinatário ativo configurado para gatilho ou resumo semanal.'
      : undefined;

  return {
    evaluatedAt,
    supabaseTablesReady: true,
    latestWeeks,
    contractsEvaluated: evaluations.length,
    triggeredCount: triggeredEvals.length,
    dispatchedLogs,
    skippedDuplicates,
    skippedReason,
    errors,
  };
}
