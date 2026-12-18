export type AnpScopeKey = 'TL' | 'MS';

export type WorkspaceView = 'memoria' | 'anp' | 'contratos' | 'alertas';

export interface Contract {
  id: string;
  code: string;
  shortCode: string;
  client: string;
  phase: string;
  vig: string;
  vigStart?: string; // ISO YYYY-MM-DD
  vigEnd?: string; // ISO YYYY-MM-DD or '' when open-ended
  isVigenciaAtiva?: boolean;
  p0: number;
  p0Date: string;
  w: number; // decimal weight, e.g. 0.3702
  th: number; // decimal threshold, e.g. 0.08
  triggerType?: 'BRUTO' | 'PONDERADO';
  customMultiplier?: number;
  prancha: number;
  plat: number;
  fleetCount?: number;
  monthlyKmPrancha?: number;
  monthlyKmPlat?: number;
  isRestricted?: boolean;
}

export interface AnpMonthPoint {
  ym: string; // YYYY-MM
  year: number;
  month: number; // 1..12
  m: string; // Short month, e.g. 'Jul'
  shortLabel: string; // e.g. 'Jul/26'
  fullMonth: string; // e.g. 'Julho/2026'
  p: number;
  min: number;
  max: number;
}

export interface AnpScopeData {
  key: AnpScopeKey;
  shortLabel: string;
  regionLabel: string;
  sourceLabel: string;
  stationsCount: number;
  collectionDate: string;
  p1: number;
  list: AnpMonthPoint[];
}

export type ContractAnpWindowMode = 'vigencia' | 'from_p0' | 'all';

export interface ContractAnpSeriesResult {
  points: AnpMonthPoint[];
  prevPointBeforeWindow: AnpMonthPoint | null;
  startYm: string | null;
  endYm: string | null;
  p0Ym: string | null;
  vigStartYm: string | null;
  vigEndYm: string | null;
  hasEarlierP0: boolean;
  spansMultipleYears: boolean;
  periodLabel: string;
  latestPoint: AnpMonthPoint | null;
  archiveRangeLabel: string;
}

export interface AuditRecord {
  id: string;
  date: string;
  op: string;
  contractCode: string;
  from: number;
  to: number;
  net: number;
  action?: string;
  ip?: string;
}

export interface TariffComputation {
  p1: number;
  dg: number; // gross decimal variation
  dn: number; // net decimal adjustment
  grossPct: number;
  netPct: number;
  thPct: number;
  marginPp: number; // grossPct - thPct
  mult: number;
  rp: number; // new prancha
  rl: number; // new plataforma
  dp: number; // delta prancha
  dl: number; // delta plataforma
  trig: boolean;
  triggerPrice: number;
  fleetCount: number;
  kmPrancha: number;
  kmPlat: number;
  fleetTotalKm: number;
  fleetPranchaMonthly: number;
  fleetPlatMonthly: number;
  fleetMonthlyImpact: number;
  fleetAnnualImpact: number;
  fleetAvgDeltaPerKm: number;
}

export const MONTH_ABBR_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

export const MONTH_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export function makeAnpPoint(
  year: number,
  month: number,
  p: number,
  min: number,
  max: number
): AnpMonthPoint {
  const safeMonth = Math.max(1, Math.min(12, month));
  const m = MONTH_ABBR_PT[safeMonth - 1];
  const mm = String(safeMonth).padStart(2, '0');
  const yy = String(year).slice(-2);
  return {
    ym: `${year}-${mm}`,
    year,
    month: safeMonth,
    m,
    shortLabel: `${m}/${yy}`,
    fullMonth: `${MONTH_FULL_PT[safeMonth - 1]}/${year}`,
    p,
    min,
    max,
  };
}

// Template neutro inicial apenas para hidratação imediata antes da resposta de /api/contracts
// (Carteira comercial completa reside exclusivamente no servidor em lib/contractsData.ts)
export const INITIAL_CONTRACTS: Contract[] = [
  {
    id: 'ct-loading-default',
    code: 'CT-MONITORAMENTO',
    shortCode: 'CT-ATUAL',
    client: 'Operação Contratual',
    phase: 'Ciclo Vigente',
    vig: '01/01/2026 até Vigente',
    vigStart: '2026-01-01',
    vigEnd: '',
    isVigenciaAtiva: true,
    p0: 5.96,
    p0Date: '30/06/2025',
    w: 0.3702,
    th: 0.08,
    triggerType: 'BRUTO',
    prancha: 8.62,
    plat: 6.1,
    fleetCount: 18,
    monthlyKmPrancha: 42000,
    monthlyKmPlat: 28000,
  },
];

export const DATA_ANP: Record<AnpScopeKey, AnpScopeData> = {
  TL: {
    key: 'TL',
    shortLabel: 'Três Lagoas',
    regionLabel: 'Três Lagoas / MS',
    sourceLabel: 'Três Lagoas / MS (8 postos pesquisados)',
    stationsCount: 8,
    collectionDate: '31/10/2026',
    p1: 7.38,
    list: [
      // 2024
      makeAnpPoint(2024, 1, 5.84, 5.64, 6.06),
      makeAnpPoint(2024, 2, 5.81, 5.61, 6.03),
      makeAnpPoint(2024, 3, 5.79, 5.59, 6.01),
      makeAnpPoint(2024, 4, 5.76, 5.55, 5.98),
      makeAnpPoint(2024, 5, 5.72, 5.52, 5.94),
      makeAnpPoint(2024, 6, 5.69, 5.49, 5.91),
      makeAnpPoint(2024, 7, 5.66, 5.46, 5.88),
      makeAnpPoint(2024, 8, 5.62, 5.42, 5.84),
      makeAnpPoint(2024, 9, 5.58, 5.39, 5.79),
      makeAnpPoint(2024, 10, 5.55, 5.36, 5.76),
      makeAnpPoint(2024, 11, 5.51, 5.32, 5.72),
      makeAnpPoint(2024, 12, 5.48, 5.29, 5.69),
      // 2025
      makeAnpPoint(2025, 1, 5.54, 5.35, 5.75),
      makeAnpPoint(2025, 2, 5.63, 5.44, 5.84),
      makeAnpPoint(2025, 3, 5.71, 5.52, 5.92),
      makeAnpPoint(2025, 4, 5.79, 5.6, 6.01),
      makeAnpPoint(2025, 5, 5.88, 5.68, 6.09),
      makeAnpPoint(2025, 6, 5.96, 5.76, 6.18),
      makeAnpPoint(2025, 7, 6.08, 5.88, 6.29),
      makeAnpPoint(2025, 8, 6.1, 5.9, 6.31),
      makeAnpPoint(2025, 9, 6.12, 5.92, 6.33),
      makeAnpPoint(2025, 10, 6.13, 5.93, 6.34),
      makeAnpPoint(2025, 11, 6.15, 5.95, 6.36),
      makeAnpPoint(2025, 12, 6.16, 5.96, 6.37),
      // 2026
      makeAnpPoint(2026, 1, 6.18, 5.99, 6.39),
      makeAnpPoint(2026, 2, 6.29, 6.09, 6.49),
      makeAnpPoint(2026, 3, 6.41, 6.19, 6.65),
      makeAnpPoint(2026, 4, 6.58, 6.35, 6.82),
      makeAnpPoint(2026, 5, 6.72, 6.48, 6.95),
      makeAnpPoint(2026, 6, 6.89, 6.65, 7.12),
      makeAnpPoint(2026, 7, 7.26, 6.98, 7.49),
      makeAnpPoint(2026, 8, 7.31, 7.05, 7.55),
      makeAnpPoint(2026, 9, 7.34, 7.1, 7.59),
      makeAnpPoint(2026, 10, 7.38, 7.15, 7.65),
    ],
  },
  MS: {
    key: 'MS',
    shortLabel: 'MS Estado',
    regionLabel: 'Mato Grosso do Sul (Estado)',
    sourceLabel: 'Mato Grosso do Sul (33 postos pesquisados)',
    stationsCount: 33,
    collectionDate: '31/10/2026',
    p1: 7.36,
    list: [
      // 2024
      makeAnpPoint(2024, 1, 5.8, 5.58, 6.08),
      makeAnpPoint(2024, 2, 5.78, 5.56, 6.05),
      makeAnpPoint(2024, 3, 5.76, 5.54, 6.02),
      makeAnpPoint(2024, 4, 5.73, 5.51, 6.0),
      makeAnpPoint(2024, 5, 5.69, 5.48, 5.96),
      makeAnpPoint(2024, 6, 5.66, 5.45, 5.93),
      makeAnpPoint(2024, 7, 5.63, 5.42, 5.9),
      makeAnpPoint(2024, 8, 5.59, 5.38, 5.86),
      makeAnpPoint(2024, 9, 5.55, 5.35, 5.82),
      makeAnpPoint(2024, 10, 5.52, 5.32, 5.78),
      makeAnpPoint(2024, 11, 5.49, 5.29, 5.75),
      makeAnpPoint(2024, 12, 5.45, 5.25, 5.71),
      // 2025
      makeAnpPoint(2025, 1, 5.51, 5.31, 5.77),
      makeAnpPoint(2025, 2, 5.6, 5.39, 5.86),
      makeAnpPoint(2025, 3, 5.68, 5.47, 5.94),
      makeAnpPoint(2025, 4, 5.76, 5.54, 6.03),
      makeAnpPoint(2025, 5, 5.85, 5.62, 6.11),
      makeAnpPoint(2025, 6, 5.93, 5.7, 6.2),
      makeAnpPoint(2025, 7, 6.05, 5.82, 6.31),
      makeAnpPoint(2025, 8, 6.07, 5.84, 6.33),
      makeAnpPoint(2025, 9, 6.09, 5.86, 6.35),
      makeAnpPoint(2025, 10, 6.1, 5.86, 6.36),
      makeAnpPoint(2025, 11, 6.12, 5.88, 6.38),
      makeAnpPoint(2025, 12, 6.13, 5.88, 6.41),
      // 2026
      makeAnpPoint(2026, 1, 6.15, 5.89, 6.45),
      makeAnpPoint(2026, 2, 6.25, 5.98, 6.55),
      makeAnpPoint(2026, 3, 6.38, 6.1, 6.69),
      makeAnpPoint(2026, 4, 6.54, 6.28, 6.85),
      makeAnpPoint(2026, 5, 6.68, 6.4, 6.98),
      makeAnpPoint(2026, 6, 6.84, 6.55, 7.15),
      makeAnpPoint(2026, 7, 7.22, 6.9, 7.52),
      makeAnpPoint(2026, 8, 7.28, 6.99, 7.58),
      makeAnpPoint(2026, 9, 7.32, 7.05, 7.6),
      makeAnpPoint(2026, 10, 7.36, 7.09, 7.68),
    ],
  },
};

export const INITIAL_AUDIT_RECORDS: AuditRecord[] = [
  {
    id: 'HOM-2025-06',
    date: '01/07/2025',
    op: 'Gestão Contratual',
    contractCode: 'CT-2023/0488-REV5',
    from: 5.48,
    to: 5.96,
    net: 3.89,
  },
  {
    id: 'HOM-2024-12',
    date: '01/01/2025',
    op: 'Diretoria Operacional',
    contractCode: 'CT-2023/0488-REV5',
    from: 5.82,
    to: 5.48,
    net: -2.16,
  },
];

export function computeTariffMemory(
  ct: Contract,
  p1: number
): TariffComputation {
  if (ct.isRestricted) {
    return {
      p1,
      dg: 0,
      dn: 0,
      grossPct: 0,
      netPct: 0,
      thPct: 0,
      marginPp: 0,
      mult: 1,
      rp: 0,
      rl: 0,
      dp: 0,
      dl: 0,
      trig: false,
      triggerPrice: 0,
      fleetCount: 0,
      kmPrancha: 0,
      kmPlat: 0,
      fleetTotalKm: 0,
      fleetPranchaMonthly: 0,
      fleetPlatMonthly: 0,
      fleetMonthlyImpact: 0,
      fleetAnnualImpact: 0,
      fleetAvgDeltaPerKm: 0,
    };
  }

  const safeP0 = Math.max(0.01, ct.p0);
  const safeW = Math.max(0.0001, ct.w);
  const dg = (p1 - safeP0) / safeP0;
  const dnPure = dg * safeW;

  const hasCustomMult =
    typeof ct.customMultiplier === 'number' &&
    Number.isFinite(ct.customMultiplier) &&
    ct.customMultiplier > 0.5 &&
    ct.customMultiplier <= 3.0;

  const mult = hasCustomMult
    ? Number((ct.customMultiplier as number).toFixed(4))
    : Number((1 + dnPure).toFixed(4));
  const dn = hasCustomMult ? mult - 1 : dnPure;

  const rp = Number((ct.prancha * mult).toFixed(2));
  const rl = Number((ct.plat * mult).toFixed(2));
  const dp = Number((rp - ct.prancha).toFixed(2));
  const dl = Number((rl - ct.plat).toFixed(2));
  const grossPct = dg * 100;
  const netPct = dn * 100;
  const thPct = ct.th * 100;

  const triggerType = ct.triggerType === 'PONDERADO' ? 'PONDERADO' : 'BRUTO';
  const comparedMetricPct = triggerType === 'PONDERADO' ? dnPure * 100 : grossPct;
  const trig =
    triggerType === 'PONDERADO'
      ? Number((dnPure * 100).toFixed(4)) >= Number(thPct.toFixed(4))
      : Number(grossPct.toFixed(4)) >= Number(thPct.toFixed(4));
  const triggerPrice =
    triggerType === 'PONDERADO'
      ? Number((safeP0 * (1 + ct.th / safeW)).toFixed(2))
      : Number((safeP0 * (1 + ct.th)).toFixed(2));

  const fleetCount = ct.fleetCount ?? 18;
  const kmPrancha = ct.monthlyKmPrancha ?? 42000;
  const kmPlat = ct.monthlyKmPlat ?? 28000;
  const fleetTotalKm = kmPrancha + kmPlat;
  const fleetPranchaMonthly = Number((dp * kmPrancha).toFixed(2));
  const fleetPlatMonthly = Number((dl * kmPlat).toFixed(2));
  const fleetMonthlyImpact = Number(
    (fleetPranchaMonthly + fleetPlatMonthly).toFixed(2)
  );
  const fleetAnnualImpact = Number((fleetMonthlyImpact * 12).toFixed(2));
  const fleetAvgDeltaPerKm =
    fleetTotalKm > 0 ? Number((fleetMonthlyImpact / fleetTotalKm).toFixed(2)) : 0;

  return {
    p1,
    dg,
    dn,
    grossPct,
    netPct,
    thPct,
    marginPp: comparedMetricPct - thPct,
    mult,
    rp,
    rl,
    dp,
    dl,
    trig,
    triggerPrice,
    fleetCount,
    kmPrancha,
    kmPlat,
    fleetTotalKm,
    fleetPranchaMonthly,
    fleetPlatMonthly,
    fleetMonthlyImpact,
    fleetAnnualImpact,
    fleetAvgDeltaPerKm,
  };
}

export function formatInt(v: number): string {
  return Math.round(v).toLocaleString('pt-BR');
}

export function formatBrl(v: number): string {
  return v.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDec(v: number, digits = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatSignedPct(v: number, digits = 2): string {
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${formatDec(Math.abs(v), digits)}%`;
}

export function formatSignedBrl(v: number): string {
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${formatBrl(Math.abs(v))}`;
}

export function formatIsoDateBr(iso?: string): string {
  if (!iso) return '';
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function parseBrDateToIso(br?: string): string {
  if (!br) return '';
  const match = br.trim().match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function isContractVigenciaAtiva(
  ct: Pick<Contract, 'isVigenciaAtiva'>
): boolean {
  return ct.isVigenciaAtiva !== false;
}

export function formatContractVigency(
  ct: Pick<Contract, 'vig' | 'vigStart' | 'vigEnd' | 'isVigenciaAtiva'>
): string {
  const startBr = formatIsoDateBr(ct.vigStart);
  const endBr = formatIsoDateBr(ct.vigEnd);
  const active = isContractVigenciaAtiva(ct);

  if (startBr && endBr) {
    return `${startBr} até ${endBr}`;
  }
  if (startBr) {
    return active ? `${startBr} até Vigente` : `${startBr} (Encerrado)`;
  }
  if (endBr) {
    return `Até ${endBr}`;
  }
  return ct.vig || (active ? 'Em vigência' : 'Encerrado');
}

export function normalizeContract(raw: Contract): Contract {
  let vigStart = raw.vigStart ?? '';
  let vigEnd = raw.vigEnd ?? '';

  if (!vigStart && raw.vig) {
    const matches = raw.vig.match(/\d{2}\/\d{2}\/\d{4}/g);
    if (matches && matches[0]) {
      vigStart = parseBrDateToIso(matches[0]);
    }
    if (!vigEnd && matches && matches[1]) {
      vigEnd = parseBrDateToIso(matches[1]);
    }
  }

  const isVigenciaAtiva = raw.isVigenciaAtiva !== false;
  const normalized: Contract = {
    ...raw,
    vigStart,
    vigEnd,
    isVigenciaAtiva,
  };
  normalized.vig = formatContractVigency(normalized);
  return normalized;
}

export function extractIsoYearMonth(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}`;
  }
  const brMatch = trimmed.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}`;
  }
  return null;
}

export function formatPointMonthYear(pt: Pick<AnpMonthPoint, 'm' | 'year'>): string {
  return `${pt.m}/${pt.year}`;
}

export function formatAnpPeriodRange(points: AnpMonthPoint[]): string {
  if (points.length === 0) return 'Sem competências';
  if (points.length === 1) return formatPointMonthYear(points[0]);
  return `${formatPointMonthYear(points[0])} – ${formatPointMonthYear(
    points[points.length - 1]
  )}`;
}

export function getContractAnpSeries(
  scopeData: AnpScopeData,
  contract: Contract,
  mode: ContractAnpWindowMode = 'vigencia'
): ContractAnpSeriesResult {
  const fullList = scopeData.list;
  const archiveRangeLabel = formatAnpPeriodRange(fullList);

  const vigStartYm = extractIsoYearMonth(contract.vigStart);
  const vigEndYm = extractIsoYearMonth(contract.vigEnd);
  const p0Ym = extractIsoYearMonth(contract.p0Date);
  const hasEarlierP0 = Boolean(p0Ym && vigStartYm && p0Ym < vigStartYm);

  let startYm: string | null = null;
  let endYm: string | null = null;

  if (mode === 'vigencia') {
    startYm = vigStartYm ?? p0Ym ?? '2026-01';
    endYm = vigEndYm;
  } else if (mode === 'from_p0') {
    startYm = p0Ym ?? vigStartYm ?? '2026-01';
    endYm = vigEndYm;
  }

  const points = fullList.filter((pt) => {
    if (startYm && pt.ym < startYm) return false;
    if (endYm && pt.ym > endYm) return false;
    return true;
  });

  let prevPointBeforeWindow: AnpMonthPoint | null = null;
  if (points.length > 0) {
    const firstIdx = fullList.findIndex((pt) => pt.ym === points[0].ym);
    if (firstIdx > 0) {
      prevPointBeforeWindow = fullList[firstIdx - 1];
    }
  }

  const spansMultipleYears =
    points.length > 1 && points[0].year !== points[points.length - 1].year;
  const latestPoint = points.length > 0 ? points[points.length - 1] : null;

  return {
    points,
    prevPointBeforeWindow,
    startYm,
    endYm,
    p0Ym,
    vigStartYm,
    vigEndYm,
    hasEarlierP0,
    spansMultipleYears,
    periodLabel: formatAnpPeriodRange(points),
    latestPoint,
    archiveRangeLabel,
  };
}

export function getContractEffectiveAnpScope(
  scopeData: AnpScopeData,
  contract: Contract
): AnpScopeData {
  const series = getContractAnpSeries(scopeData, contract, 'vigencia');
  if (series.points.length === 0) {
    return {
      ...scopeData,
      list: [],
    };
  }

  const last = series.points[series.points.length - 1];
  const latestArchive = scopeData.list[scopeData.list.length - 1];
  const isLatestArchive = latestArchive && last.ym === latestArchive.ym;

  let collectionDate = scopeData.collectionDate;
  if (!isLatestArchive) {
    const endBr = formatIsoDateBr(contract.vigEnd);
    collectionDate =
      endBr && extractIsoYearMonth(contract.vigEnd) === last.ym
        ? endBr
        : last.fullMonth;
  }

  return {
    ...scopeData,
    p1: last.p,
    collectionDate,
    list: series.points,
  };
}
