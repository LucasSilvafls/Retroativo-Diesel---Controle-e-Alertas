import type { AnpPriceRecord, AnpScope, ContractConfig, HomologationRecord } from './types';
import { getAnpHistoryByScope } from './anpHistoryData';
import { formatDateBR, formatDateISO, parseWeekRange } from './anpUtils';
import { getContractUniqueKey } from './contractUtils';
import {
  DATA_ANP,
  formatContractVigency,
  makeAnpPoint,
  normalizeContract,
  parseBrDateToIso,
  type AnpMonthPoint,
  type AnpScopeData,
  type AnpScopeKey,
  type AuditRecord,
  type Contract,
} from './contracts-data';

export function anpScopeToKey(scope?: AnpScope): AnpScopeKey {
  return scope === 'MS' ? 'MS' : 'TL';
}

export function keyToAnpScope(key: AnpScopeKey): AnpScope {
  return key === 'MS' ? 'MS' : 'TRES_LAGOAS';
}

export function contractConfigToUiContract(cfg: ContractConfig): Contract {
  const id = cfg.id?.trim() || getContractUniqueKey(cfg);
  const vigStart = formatDateISO(cfg.startDate) || parseBrDateToIso(cfg.startDate);
  const vigEnd = cfg.endDate
    ? formatDateISO(cfg.endDate) || parseBrDateToIso(cfg.endDate)
    : '';
  const isVigenciaAtiva =
    cfg.isVigenciaAtiva !== undefined
      ? cfg.isVigenciaAtiva
      : cfg.status !== 'Encerrado / Fase Concluída';

  const base: Contract = {
    id,
    code: cfg.contractNumber,
    shortCode: cfg.shortName || cfg.contractNumber.slice(0, 14),
    client: cfg.client,
    phase: cfg.phaseName || 'Ciclo Vigente',
    vig: '',
    vigStart,
    vigEnd,
    isVigenciaAtiva,
    p0: cfg.baseP0,
    p0Date: formatDateBR(cfg.baseDate) || cfg.baseDate,
    w: cfg.dieselWeight,
    th: cfg.triggerThreshold,
    triggerType: cfg.triggerType || 'BRUTO',
    customMultiplier: cfg.customMultiplier,
    prancha: cfg.tariffs.prancha.baseRate,
    plat: cfg.tariffs.plataforma.baseRate,
    fleetCount: cfg.fleetCount ?? 18,
    monthlyKmPrancha: cfg.monthlyKmPrancha ?? 42000,
    monthlyKmPlat: cfg.monthlyKmPlat ?? 28000,
  };

  return normalizeContract(base);
}

export function uiContractToContractConfig(
  ct: Contract,
  existing?: ContractConfig,
  latestP1?: number,
  latestDate?: string
): ContractConfig {
  const startDate = ct.vigStart ? formatDateBR(ct.vigStart) : existing?.startDate || '01/01/2026';
  const endDate = ct.vigEnd ? formatDateBR(ct.vigEnd) : '';
  const isAtiva = ct.isVigenciaAtiva !== false;

  return {
    id: ct.id,
    contractNumber: ct.code,
    client: ct.client,
    shortName: ct.shortCode,
    phaseName: ct.phase,
    startDate,
    endDate,
    isVigenciaAtiva: isAtiva,
    segment: existing?.segment || 'Logística Florestal Dedicada',
    location: existing?.location || 'Três Lagoas / MS',
    defaultAnpScope: existing?.defaultAnpScope || 'TRES_LAGOAS',
    status: isAtiva
      ? existing?.status === 'Homologado'
        ? 'Homologado'
        : 'Ativo & Operacional'
      : 'Encerrado / Fase Concluída',
    baseP0: ct.p0,
    baseDate: ct.p0Date,
    currentP1: latestP1 ?? existing?.currentP1 ?? ct.p0,
    currentDate: latestDate ?? existing?.currentDate ?? '31/10/2026',
    anpSource: existing?.anpSource || 'ANP Três Lagoas Oficial 2026 (8 Postos)',
    dieselWeight: ct.w,
    triggerThreshold: ct.th,
    triggerType: ct.triggerType || existing?.triggerType || 'BRUTO',
    customMultiplier: ct.customMultiplier ?? existing?.customMultiplier,
    fleetCount: ct.fleetCount ?? 18,
    monthlyKmPrancha: ct.monthlyKmPrancha ?? 42000,
    monthlyKmPlat: ct.monthlyKmPlat ?? 28000,
    tariffs: {
      prancha: {
        id: 'prancha',
        name: existing?.tariffs.prancha.name || 'Transporte Prancha',
        description:
          existing?.tariffs.prancha.description ||
          'Pesados / Máquinas Florestais (Tarifa Base Contratual)',
        baseRate: ct.prancha,
      },
      plataforma: {
        id: 'plataforma',
        name: existing?.tariffs.plataforma.name || 'Transporte Plataforma',
        description:
          existing?.tariffs.plataforma.description ||
          'Cargas Gerais e Silvicultura (Tarifa Base Contratual)',
        baseRate: ct.plat,
      },
    },
  };
}

export function homologationToAuditRecord(
  rec: HomologationRecord,
  contractCode = 'CT-2023/0488-REV5'
): AuditRecord {
  return {
    id: rec.id,
    date: formatDateBR(rec.effectiveDate) || rec.effectiveDate,
    op: rec.operator,
    contractCode: rec.contractCode || contractCode,
    from: rec.previousP0,
    to: rec.newP0,
    net: Number(rec.deltaApprovedPercent.toFixed(2)),
  };
}

function extractStationsCount(subRegion: string | undefined, fallback: number): number {
  if (!subRegion) return fallback;
  const match = subRegion.match(/(\d+)\s*postos?/i);
  if (!match) return fallback;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function extractCollectionDate(rec: AnpPriceRecord | undefined, fallback: string): string {
  if (!rec) return fallback;
  const range = parseWeekRange(rec.period, rec.year || 2026);
  if (range) {
    const d = range.endDate;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return fallback;
}

function aggregateWeeklyRecordsToMonthlyPoints(records: AnpPriceRecord[]): AnpMonthPoint[] {
  // Records arrive sorted newest-first from mergeAndSortAnpRecords.
  const byYm = new Map<
    string,
    { year: number; month: number; latestPrice: number; min: number; max: number }
  >();

  for (const rec of records) {
    const year = rec.year || 2026;
    const month = rec.month || 1;
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    const minVal = Number.isFinite(rec.minPrice) && rec.minPrice > 0 ? rec.minPrice : rec.dieselS10Price;
    const maxVal = Number.isFinite(rec.maxPrice) && rec.maxPrice > 0 ? rec.maxPrice : rec.dieselS10Price;

    const existing = byYm.get(ym);
    if (!existing) {
      byYm.set(ym, {
        year,
        month,
        latestPrice: Number(rec.dieselS10Price.toFixed(2)),
        min: Number(minVal.toFixed(2)),
        max: Number(maxVal.toFixed(2)),
      });
    } else {
      existing.min = Math.min(existing.min, Number(minVal.toFixed(2)));
      existing.max = Math.max(existing.max, Number(maxVal.toFixed(2)));
    }
  }

  return Array.from(byYm.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, entry]) =>
      makeAnpPoint(entry.year, entry.month, entry.latestPrice, entry.min, entry.max)
    );
}

/**
 * Combina a base histórica 2024–2025 de referência com as coletas reais de 2026+
 * hidratadas pelo Supabase (/api/anp-history) e sincronizações ao vivo (/api/sync-anp).
 */
export function buildDynamicAnpScopeMap(
  anpData: AnpPriceRecord[]
): Record<AnpScopeKey, AnpScopeData> {
  const buildForKey = (key: AnpScopeKey): AnpScopeData => {
    const scopeEnum: AnpScope = key === 'MS' ? 'MS' : 'TRES_LAGOAS';
    const baseScope = DATA_ANP[key];
    const scopedWeekly = getAnpHistoryByScope(scopeEnum, anpData);
    const latestWeekly = scopedWeekly[0];

    const pre2026Points = baseScope.list.filter((pt) => pt.year < 2026);
    const dynamic2026Plus = aggregateWeeklyRecordsToMonthlyPoints(scopedWeekly);

    // Fallback to static 2026+ points only if dynamic list is empty
    const mergedPoints =
      dynamic2026Plus.length > 0
        ? [...pre2026Points, ...dynamic2026Plus]
        : baseScope.list;

    const stationsCount = extractStationsCount(
      latestWeekly?.subRegion,
      baseScope.stationsCount
    );
    const collectionDate = extractCollectionDate(
      latestWeekly,
      baseScope.collectionDate
    );
    const p1 = latestWeekly
      ? Number(latestWeekly.dieselS10Price.toFixed(2))
      : baseScope.p1;

    const sourceLabel =
      key === 'TL'
        ? `Três Lagoas / MS (${stationsCount} postos pesquisados)`
        : `Mato Grosso do Sul (${stationsCount} postos pesquisados)`;

    return {
      ...baseScope,
      stationsCount,
      collectionDate,
      p1,
      sourceLabel,
      list: mergedPoints,
    };
  };

  return {
    TL: buildForKey('TL'),
    MS: buildForKey('MS'),
  };
}

export { formatContractVigency };
