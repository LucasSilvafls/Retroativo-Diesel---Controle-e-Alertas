import crypto from 'crypto';
import { getSupabaseServerConfig, isSupabaseTableMissing } from './alertsServer';
import {
  INITIAL_AUDIT_RECORDS,
  normalizeContract,
  type AuditRecord,
  type Contract,
} from './contracts-data';
import { ENTERPRISE_CONTRACTS } from './contractsData';
import type { ContractConfig } from './types';
import {
  contractConfigToUiContract,
  uiContractToContractConfig,
} from './ui-adapters';

export type ContractAuditAction =
  | 'CRIAR_CONTRATO'
  | 'ATUALIZAR_PARAMETROS'
  | 'NOVA_FASE'
  | 'EXCLUIR_CONTRATO'
  | 'RESTAURAR_PADRAO'
  | 'HOMOLOGAR_REAJUSTE';

export interface ContractAuditLogEntry {
  id: string;
  contrato_id: string;
  contrato_codigo: string;
  acao: ContractAuditAction;
  operador: string;
  ip_origem: string;
  user_agent: string;
  valores_anteriores: Record<string, unknown> | null;
  valores_novos: Record<string, unknown> | null;
  criado_em: string;
}

// Estado canônico em servidor (Single Source of Truth compartilhado entre UI e Cron Alerts)
let serverContractConfigs: ContractConfig[] = structuredClone(ENTERPRISE_CONTRACTS);
let serverAuditLogs: ContractAuditLogEntry[] = [];

export function resetServerContractsForTesting(): void {
  serverContractConfigs = structuredClone(ENTERPRISE_CONTRACTS);
  serverAuditLogs = [];
}

export function getServerContractConfigsSnapshot(): ContractConfig[] {
  return structuredClone(serverContractConfigs);
}

export function getServerAuditLogsSnapshot(): ContractAuditLogEntry[] {
  return structuredClone(serverAuditLogs);
}

function isContractConfigRecord(value: unknown): value is ContractConfig {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    obj.id.length > 0 &&
    typeof obj.contractNumber === 'string' &&
    typeof obj.baseP0 === 'number' &&
    Number.isFinite(obj.baseP0)
  );
}

/**
 * Reconstrói o portfólio canônico de contratos a partir da trilha imutável
 * de auditoria (`contratos_auditoria`), garantindo consistência entre instâncias serverless.
 */
export function applyAuditEventsToConfigs(
  baseConfigs: ContractConfig[],
  events: Array<
    Pick<ContractAuditLogEntry, 'contrato_id' | 'acao' | 'valores_anteriores' | 'valores_novos'>
  >
): ContractConfig[] {
  let configs = structuredClone(baseConfigs);

  for (const ev of events) {
    if (ev.acao === 'RESTAURAR_PADRAO') {
      configs = structuredClone(ENTERPRISE_CONTRACTS);
      continue;
    }

    if (ev.acao === 'EXCLUIR_CONTRATO') {
      const next = configs.filter((c) => c.id !== ev.contrato_id);
      if (next.length > 0) {
        configs = next;
      }
      continue;
    }

    if (ev.acao === 'NOVA_FASE' || ev.acao === 'CRIAR_CONTRATO') {
      const beforeObj =
        ev.valores_anteriores && typeof ev.valores_anteriores === 'object'
          ? (ev.valores_anteriores as Record<string, unknown>)
          : null;
      const closedSourceId =
        ev.acao === 'NOVA_FASE' && typeof beforeObj?.closedSourceId === 'string'
          ? beforeObj.closedSourceId
          : null;
      const closedEndDate =
        typeof beforeObj?.closedEndDate === 'string' ? beforeObj.closedEndDate : undefined;

      if (closedSourceId) {
        configs = configs.map((cfg) => {
          if (cfg.id !== closedSourceId) return cfg;
          return {
            ...cfg,
            endDate: closedEndDate ?? cfg.endDate ?? '',
            isVigenciaAtiva: false,
            status: 'Encerrado / Fase Concluída' as const,
          };
        });
      }

      if (isContractConfigRecord(ev.valores_novos)) {
        const createdCfg = structuredClone(ev.valores_novos);
        const existingIdx = configs.findIndex((c) => c.id === createdCfg.id);
        if (existingIdx >= 0) {
          configs[existingIdx] = createdCfg;
        } else {
          configs = [createdCfg, ...configs];
        }
      }
      continue;
    }

    if (ev.acao === 'ATUALIZAR_PARAMETROS') {
      if (isContractConfigRecord(ev.valores_novos)) {
        const updatedCfg = structuredClone(ev.valores_novos);
        const targetId = updatedCfg.id || ev.contrato_id;
        const idx = configs.findIndex((c) => c.id === targetId);
        if (idx >= 0) {
          configs[idx] = updatedCfg;
        } else {
          configs = [updatedCfg, ...configs];
        }
      }
    }
  }

  return configs.length > 0 ? configs : structuredClone(ENTERPRISE_CONTRACTS);
}

/**
 * Sincroniza `serverContractConfigs` a partir do Supabase (`contratos_auditoria`)
 * para evitar perda de estado entre instâncias serverless / cold starts.
 */
export async function syncServerContractsFromSupabase(): Promise<{ loadedFromDb: boolean }> {
  const sb = getSupabaseServerConfig();
  if (!sb.configured) {
    return { loadedFromDb: false };
  }

  try {
    const resp = await fetch(
      `${sb.url}/rest/v1/contratos_auditoria?select=id,contrato_id,acao,valores_anteriores,valores_novos,criado_em&order=criado_em.desc&limit=500`,
      {
        method: 'GET',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
        },
        cache: 'no-store',
      }
    );

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      if (!isSupabaseTableMissing(resp.status, txt)) {
        console.error('[contractsServer] Falha ao carregar contratos_auditoria:', resp.status);
      }
      return { loadedFromDb: false };
    }

    const rows = (await resp.json().catch(() => [])) as ContractAuditLogEntry[];
    if (!Array.isArray(rows)) {
      return { loadedFromDb: false };
    }

    const chronological = rows.slice().reverse();
    serverContractConfigs = applyAuditEventsToConfigs(ENTERPRISE_CONTRACTS, chronological);
    return { loadedFromDb: true };
  } catch (err) {
    console.error('[contractsServer] Erro de rede ao sincronizar contratos do Supabase:', err);
    return { loadedFromDb: false };
  }
}

export async function loadServerContractConfigsSnapshot(): Promise<ContractConfig[]> {
  await syncServerContractsFromSupabase();
  return getServerContractConfigsSnapshot();
}

export interface ContractValidationResult {
  ok: boolean;
  error?: string;
  contract?: Contract;
}

function isIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const dt = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === val;
}

/**
 * Validação determinística server-side de todos os parâmetros de negócio do contrato.
 * Impede valores negativos, nulos, NaN, divisões por zero ou limites absurdos.
 */
export function validateAndNormalizeContractInput(
  raw: Record<string, unknown>,
  fallbackId?: string
): ContractValidationResult {
  const id = String(raw.id || fallbackId || `ct-${Date.now().toString(36)}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  if (!id) {
    return { ok: false, error: 'Identificador do contrato inválido.' };
  }

  const client = String(raw.client || '').trim();
  if (client.length < 2 || client.length > 160) {
    return { ok: false, error: 'Nome do cliente deve ter entre 2 e 160 caracteres.' };
  }

  const code = String(raw.code || '').trim();
  if (code.length < 2 || code.length > 100) {
    return { ok: false, error: 'Código do contrato deve ter entre 2 e 100 caracteres.' };
  }

  const shortCode = (String(raw.shortCode || '').trim() || code.slice(0, 14)).slice(0, 40);
  const phase = String(raw.phase || '').trim();
  if (phase.length < 2 || phase.length > 120) {
    return { ok: false, error: 'Fase ou ciclo contratual deve ter entre 2 e 120 caracteres.' };
  }

  const vigStart = String(raw.vigStart || '').trim();
  if (vigStart && !isIsoDate(vigStart)) {
    return { ok: false, error: 'Data de início da vigência inválida (use YYYY-MM-DD).' };
  }

  const vigEnd = String(raw.vigEnd || '').trim();
  if (vigEnd && !isIsoDate(vigEnd)) {
    return { ok: false, error: 'Data de término da vigência inválida (use YYYY-MM-DD).' };
  }

  if (vigStart && vigEnd && vigEnd < vigStart) {
    return {
      ok: false,
      error: 'A data de término da vigência não pode ser anterior ao início.',
    };
  }

  const p0 = Number(raw.p0);
  if (!Number.isFinite(p0) || p0 < 0.5 || p0 > 50) {
    return {
      ok: false,
      error: 'Preço-base P0 fora dos limites contratuais permitidos (R$ 0,50 a R$ 50,00/L).',
    };
  }

  const w = Number(raw.w);
  if (!Number.isFinite(w) || w < 0.01 || w > 1.0) {
    return {
      ok: false,
      error: 'Peso do diesel (W) fora dos limites permitidos (1% a 100%, ou 0.01 a 1.00).',
    };
  }

  const th = Number(raw.th);
  if (!Number.isFinite(th) || th < 0.005 || th > 1.0) {
    return {
      ok: false,
      error: 'Limiar de gatilho fora dos limites permitidos (0,5% a 100%, ou 0.005 a 1.00).',
    };
  }

  const prancha = Number(raw.prancha);
  if (!Number.isFinite(prancha) || prancha < 0.1 || prancha > 1000) {
    return {
      ok: false,
      error: 'Tarifa Prancha fora dos limites permitidos (R$ 0,10 a R$ 1.000,00/km).',
    };
  }

  const plat = Number(raw.plat);
  if (!Number.isFinite(plat) || plat < 0.1 || plat > 1000) {
    return {
      ok: false,
      error: 'Tarifa Plataforma fora dos limites permitidos (R$ 0,10 a R$ 1.000,00/km).',
    };
  }

  const fleetCount =
    raw.fleetCount !== undefined && raw.fleetCount !== null && raw.fleetCount !== ''
      ? Math.round(Number(raw.fleetCount))
      : 18;
  if (!Number.isFinite(fleetCount) || fleetCount < 1 || fleetCount > 5000) {
    return { ok: false, error: 'Quantidade de conjuntos da frota inválida (1 a 5.000).' };
  }

  const monthlyKmPrancha =
    raw.monthlyKmPrancha !== undefined && raw.monthlyKmPrancha !== null && raw.monthlyKmPrancha !== ''
      ? Math.round(Number(raw.monthlyKmPrancha))
      : 42000;
  if (!Number.isFinite(monthlyKmPrancha) || monthlyKmPrancha < 0 || monthlyKmPrancha > 50_000_000) {
    return { ok: false, error: 'Quilometragem mensal Prancha fora dos limites válidos.' };
  }

  const monthlyKmPlat =
    raw.monthlyKmPlat !== undefined && raw.monthlyKmPlat !== null && raw.monthlyKmPlat !== ''
      ? Math.round(Number(raw.monthlyKmPlat))
      : 28000;
  if (!Number.isFinite(monthlyKmPlat) || monthlyKmPlat < 0 || monthlyKmPlat > 50_000_000) {
    return { ok: false, error: 'Quilometragem mensal Plataforma fora dos limites válidos.' };
  }

  const triggerType = raw.triggerType === 'PONDERADO' ? 'PONDERADO' : 'BRUTO';

  let customMultiplier: number | undefined;
  if (
    raw.customMultiplier !== undefined &&
    raw.customMultiplier !== null &&
    raw.customMultiplier !== ''
  ) {
    const cm = Number(raw.customMultiplier);
    if (!Number.isFinite(cm) || cm <= 0.5 || cm > 3.0) {
      return {
        ok: false,
        error: 'Fator multiplicador customizado fora dos limites seguros (0,5001 a 3,0000).',
      };
    }
    customMultiplier = Number(cm.toFixed(4));
  }

  const p0Date = (String(raw.p0Date || '01/01/2026').trim() || '01/01/2026').slice(0, 30);
  const isVigenciaAtiva = raw.isVigenciaAtiva !== false;

  const contract = normalizeContract({
    id,
    code,
    shortCode,
    client,
    phase,
    vig: '',
    vigStart,
    vigEnd,
    isVigenciaAtiva,
    p0: Number(p0.toFixed(4)),
    p0Date,
    w: Number(w.toFixed(6)),
    th: Number(th.toFixed(6)),
    triggerType,
    customMultiplier,
    prancha: Number(prancha.toFixed(2)),
    plat: Number(plat.toFixed(2)),
    fleetCount,
    monthlyKmPrancha,
    monthlyKmPlat,
  });

  return { ok: true, contract };
}

function formatIsoToBrDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function mapAuditEntryToUiRecord(
  entry: ContractAuditLogEntry,
  includeIp = false
): AuditRecord {
  const prevP0 = Number(
    (entry.valores_anteriores as Record<string, unknown> | null)?.baseP0 ??
      (entry.valores_anteriores as Record<string, unknown> | null)?.p0 ??
      0
  );
  const nextP0 = Number(
    (entry.valores_novos as Record<string, unknown> | null)?.baseP0 ??
      (entry.valores_novos as Record<string, unknown> | null)?.p0 ??
      prevP0
  );
  const weight = Number(
    (entry.valores_novos as Record<string, unknown> | null)?.dieselWeight ??
      (entry.valores_novos as Record<string, unknown> | null)?.w ??
      0.3702
  );
  const net =
    prevP0 > 0 && nextP0 > 0
      ? Number(((((nextP0 - prevP0) / prevP0) * 100) * weight).toFixed(2))
      : 0;

  return {
    id: `AUD-${entry.id.slice(0, 8).toUpperCase()}`,
    date: formatIsoToBrDate(entry.criado_em),
    op: includeIp && entry.ip_origem ? `${entry.operador} (${entry.ip_origem})` : entry.operador,
    contractCode: entry.contrato_codigo,
    from: prevP0 || nextP0,
    to: nextP0 || prevP0,
    net,
    action: entry.acao,
    ...(includeIp ? { ip: entry.ip_origem } : {}),
  };
}

export async function recordContractAuditEntry(params: {
  contratoId: string;
  contratoCodigo: string;
  acao: ContractAuditAction;
  operador: string;
  ip: string;
  userAgent: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}): Promise<ContractAuditLogEntry> {
  const entry: ContractAuditLogEntry = {
    id: crypto.randomUUID(),
    contrato_id: params.contratoId.slice(0, 120),
    contrato_codigo: params.contratoCodigo.slice(0, 120),
    acao: params.acao,
    operador: (params.operador.trim() || 'Gestão Contratual').slice(0, 160),
    ip_origem: (params.ip || 'unknown').slice(0, 64),
    user_agent: (params.userAgent || 'unknown').slice(0, 255),
    valores_anteriores: params.before,
    valores_novos: params.after,
    criado_em: new Date().toISOString(),
  };

  serverAuditLogs.unshift(entry);
  if (serverAuditLogs.length > 200) {
    serverAuditLogs = serverAuditLogs.slice(0, 200);
  }

  const sb = getSupabaseServerConfig();
  if (sb.configured) {
    try {
      const resp = await fetch(`${sb.url}/rest/v1/contratos_auditoria`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: entry.id,
          contrato_id: entry.contrato_id,
          contrato_codigo: entry.contrato_codigo,
          acao: entry.acao,
          operador: entry.operador,
          ip_origem: entry.ip_origem,
          user_agent: entry.user_agent,
          valores_anteriores: entry.valores_anteriores,
          valores_novos: entry.valores_novos,
          criado_em: entry.criado_em,
        }),
      });
      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        if (!isSupabaseTableMissing(resp.status, txt)) {
          console.error('[contractsServer] Falha ao persistir contratos_auditoria:', resp.status);
        }
      }
    } catch {
      // Mantém registro em memória caso rede/tabela indisponível
    }
  }

  return entry;
}

async function syncContractUpdateToSupabase(cfg: ContractConfig): Promise<void> {
  const sb = getSupabaseServerConfig();
  if (!sb.configured) return;

  try {
    const headers = {
      apikey: sb.key,
      Authorization: `Bearer ${sb.key}`,
      'Content-Type': 'application/json',
    };

    const codeFilter = encodeURIComponent(cfg.contractNumber);
    await fetch(`${sb.url}/rest/v1/contratos?codigo_contrato=eq.${codeFilter}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        peso_diesel: cfg.dieselWeight,
        tipo_gatilho: cfg.triggerType || 'BRUTO',
        percentual_gatilho: Number((cfg.triggerThreshold * 100).toFixed(4)),
        preco_base_p0: cfg.baseP0,
        ativo: cfg.isVigenciaAtiva !== false,
        municipio_anp:
          cfg.defaultAnpScope === 'MS' ? 'MATO GROSSO DO SUL (ESTADO)' : 'TRÊS LAGOAS',
      }),
    });
  } catch {
    // Sincronização best-effort com tabela relacional caso o código exista no banco
  }
}

export async function fetchAuditRecordsForWorkspace(includeIp = false): Promise<AuditRecord[]> {
  const sb = getSupabaseServerConfig();
  let dbEntries: ContractAuditLogEntry[] = [];

  if (sb.configured) {
    try {
      const resp = await fetch(
        `${sb.url}/rest/v1/contratos_auditoria?select=*&order=criado_em.desc&limit=50`,
        {
          method: 'GET',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
          },
          cache: 'no-store',
        }
      );
      if (resp.ok) {
        const rows = (await resp.json().catch(() => [])) as ContractAuditLogEntry[];
        if (Array.isArray(rows)) {
          dbEntries = rows;
        }
      }
    } catch {
      // Fallback para logs em memória
    }
  }

  const seen = new Set<string>();
  const combined: ContractAuditLogEntry[] = [];
  for (const item of [...serverAuditLogs, ...dbEntries]) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      combined.push(item);
    }
  }

  const mapped = combined.map((e) => mapAuditEntryToUiRecord(e, includeIp));
  return [...mapped, ...INITIAL_AUDIT_RECORDS];
}

export function getUiContractsForResponse(maskConfidential = false): Contract[] {
  return serverContractConfigs.map((cfg, idx) => {
    const ui = contractConfigToUiContract(cfg);
    if (!maskConfidential) return ui;
    const seq = String(idx + 1).padStart(2, '0');
    return {
      id: ui.id,
      client: `Cliente Sigiloso #${seq}`,
      code: `CT-BLOQUEADO-${seq}`,
      shortCode: `SIGIL-${seq}`,
      phase: 'Dados Travados (Perfil Auditor)',
      vig: 'Acesso Restrito',
      vigStart: undefined,
      vigEnd: undefined,
      isVigenciaAtiva: ui.isVigenciaAtiva,
      p0: 0,
      p0Date: 'Bloqueado',
      w: 0,
      th: 0,
      triggerType: undefined,
      customMultiplier: undefined,
      prancha: 0,
      plat: 0,
      fleetCount: 0,
      monthlyKmPrancha: 0,
      monthlyKmPlat: 0,
      isRestricted: true,
    };
  });
}

export async function getUiContractsForResponseAsync(maskConfidential = false): Promise<Contract[]> {
  await syncServerContractsFromSupabase();
  return getUiContractsForResponse(maskConfidential);
}

export async function applyServerContractUpdate(params: {
  contract: Contract;
  operador: string;
  ip: string;
  userAgent: string;
}): Promise<{ updated: Contract; audit: ContractAuditLogEntry }> {
  await syncServerContractsFromSupabase();

  const idx = serverContractConfigs.findIndex((c) => c.id === params.contract.id);
  const existing = idx >= 0 ? serverContractConfigs[idx] : undefined;
  const beforeSnap = existing ? (structuredClone(existing) as unknown as Record<string, unknown>) : null;

  const nextConfig = uiContractToContractConfig(params.contract, existing);
  if (idx >= 0) {
    serverContractConfigs[idx] = nextConfig;
  } else {
    serverContractConfigs = [nextConfig, ...serverContractConfigs];
  }

  await syncContractUpdateToSupabase(nextConfig);
  const audit = await recordContractAuditEntry({
    contratoId: nextConfig.id || params.contract.id,
    contratoCodigo: nextConfig.contractNumber,
    acao: existing ? 'ATUALIZAR_PARAMETROS' : 'CRIAR_CONTRATO',
    operador: params.operador,
    ip: params.ip,
    userAgent: params.userAgent,
    before: beforeSnap,
    after: structuredClone(nextConfig) as unknown as Record<string, unknown>,
  });

  return {
    updated: contractConfigToUiContract(nextConfig),
    audit,
  };
}

export async function applyServerContractCreation(params: {
  contract: Contract;
  closeSourceId?: string;
  operador: string;
  ip: string;
  userAgent: string;
}): Promise<{ contracts: Contract[]; created: Contract; audit: ContractAuditLogEntry }> {
  await syncServerContractsFromSupabase();

  const newConfig = uiContractToContractConfig(params.contract);
  let closedEndDate: string | undefined;

  if (params.closeSourceId) {
    serverContractConfigs = serverContractConfigs.map((cfg) => {
      if (cfg.id !== params.closeSourceId) return cfg;
      let endDateStr = cfg.endDate || '';
      if (params.contract.vigStart) {
        const dt = new Date(`${params.contract.vigStart}T12:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() - 1);
        const iso = dt.toISOString().slice(0, 10);
        const [y, m, d] = iso.split('-');
        endDateStr = `${d}/${m}/${y}`;
      }
      closedEndDate = endDateStr;
      return {
        ...cfg,
        endDate: endDateStr,
        isVigenciaAtiva: false,
        status: 'Encerrado / Fase Concluída' as const,
      };
    });
  }

  serverContractConfigs = [newConfig, ...serverContractConfigs];

  const audit = await recordContractAuditEntry({
    contratoId: newConfig.id || params.contract.id,
    contratoCodigo: newConfig.contractNumber,
    acao: params.closeSourceId ? 'NOVA_FASE' : 'CRIAR_CONTRATO',
    operador: params.operador,
    ip: params.ip,
    userAgent: params.userAgent,
    before: params.closeSourceId
      ? { closedSourceId: params.closeSourceId, ...(closedEndDate ? { closedEndDate } : {}) }
      : null,
    after: structuredClone(newConfig) as unknown as Record<string, unknown>,
  });

  return {
    contracts: getUiContractsForResponse(false),
    created: contractConfigToUiContract(newConfig),
    audit,
  };
}

export async function applyServerContractDeletion(params: {
  id: string;
  operador: string;
  ip: string;
  userAgent: string;
}): Promise<{ ok: boolean; error?: string; contracts?: Contract[]; audit?: ContractAuditLogEntry }> {
  await syncServerContractsFromSupabase();

  if (serverContractConfigs.length <= 1) {
    return { ok: false, error: 'É obrigatório manter ao menos 1 contrato ativo no portfólio.' };
  }

  const target = serverContractConfigs.find((c) => c.id === params.id);
  if (!target) {
    return { ok: false, error: 'Contrato não localizado no servidor.' };
  }

  serverContractConfigs = serverContractConfigs.filter((c) => c.id !== params.id);

  const audit = await recordContractAuditEntry({
    contratoId: target.id || params.id,
    contratoCodigo: target.contractNumber,
    acao: 'EXCLUIR_CONTRATO',
    operador: params.operador,
    ip: params.ip,
    userAgent: params.userAgent,
    before: structuredClone(target) as unknown as Record<string, unknown>,
    after: null,
  });

  return {
    ok: true,
    contracts: getUiContractsForResponse(false),
    audit,
  };
}

export async function applyServerContractsReset(params: {
  operador: string;
  ip: string;
  userAgent: string;
}): Promise<{ contracts: Contract[]; audit: ContractAuditLogEntry }> {
  const prevCount = serverContractConfigs.length;
  serverContractConfigs = structuredClone(ENTERPRISE_CONTRACTS);

  const audit = await recordContractAuditEntry({
    contratoId: 'PORTFOLIO_GLOBAL',
    contratoCodigo: 'PORTFOLIO_PADRAO',
    acao: 'RESTAURAR_PADRAO',
    operador: params.operador,
    ip: params.ip,
    userAgent: params.userAgent,
    before: { totalContratos: prevCount },
    after: { totalContratos: serverContractConfigs.length },
  });

  return {
    contracts: getUiContractsForResponse(false),
    audit,
  };
}
