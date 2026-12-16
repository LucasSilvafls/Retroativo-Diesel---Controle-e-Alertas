import { AnpPriceRecord, RetroactiveSimulation } from './types';

export const MONTH_NAMES_FULL = [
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
];

/**
 * Formata um percentual de limiar de gatilho (ex: 8 -> "8", 7.5 -> "7.5", 8.25 -> "8.25"),
 * evitando artefatos de ponto flutuante (ex: 14.000000000000002) e arredondamentos indevidos.
 */
export function formatThresholdPct(pct: number): string {
  if (!Number.isFinite(pct)) return '0';
  const rounded = Math.round(pct * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(Number(rounded.toFixed(2)));
}

export interface TriggerMonthInfo {
  periodMonth: string;
  year: number;
  month: number;
  avgDelta: number;
  maxDelta: number;
  triggerWeeks: number;
  totalWeeks: number;
}

/**
 * Converte strings de datas em formatos comuns (DD/MM/AAAA ou YYYY-MM-DD) para um objeto Date válido.
 */
export function parseFlexibleDate(dateStr?: string | null): Date | null {
  if (!dateStr || !dateStr.trim()) return null;
  const s = dateStr.trim();
  // Formato ISO: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  // Formato Brasileiro: DD/MM/AAAA
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  // Formato Mês/Ano: MM/AAAA
  if (/^\d{1,2}\/\d{4}$/.test(s)) {
    const [m, y] = s.split('/').map(Number);
    return new Date(y, m - 1, 1, 0, 0, 0, 0);
  }
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formata para DD/MM/AAAA (padrão brasileiro de visualização)
 */
export function formatDateBR(dateStr?: string | null): string {
  if (!dateStr || !dateStr.trim()) return '';
  const d = parseFlexibleDate(dateStr);
  if (!d) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Formata para YYYY-MM-DD (para inputs HTML do tipo date)
 */
export function formatDateISO(dateStr?: string | null): string {
  if (!dateStr || !dateStr.trim()) return '';
  const d = parseFlexibleDate(dateStr);
  if (!d) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${year}-${month}-${day}`;
}

/**
 * Extrai o intervalo de datas da string de período da ANP (ex: "28/06 a 04/07/2026")
 */
export function parseWeekRange(
  period: string,
  defaultYear = 2026
): { startDate: Date; endDate: Date; midDate: Date } | null {
  if (!period) return null;
  const m = period.match(
    /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*a\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/
  );
  if (!m) return null;

  const d1 = parseInt(m[1], 10);
  const m1 = parseInt(m[2], 10) - 1;
  const d2 = parseInt(m[4], 10);
  const m2 = parseInt(m[5], 10) - 1;
  const y2 = parseInt(m[6], 10) || defaultYear;
  let y1 = m[3] ? parseInt(m[3], 10) : y2;

  // Trata transição de ano civil (ex.: "28/12 a 03/01/2026", onde dezembro pertence a 2025)
  if (!m[3] && m1 > m2) {
    y1 = y2 - 1;
  }

  const start = new Date(y1, m1, d1, 0, 0, 0, 0);
  const end = new Date(y2, m2, d2, 23, 59, 59, 999);
  const mid = new Date(Math.floor((start.getTime() + end.getTime()) / 2));

  return { startDate: start, endDate: end, midDate: mid };
}

/**
 * Verifica se um registro da ANP pertence ao intervalo de vigência do contrato.
 * Utiliza a data média da semana para alocação precisa de cada semana sem sobreposição.
 */
export function isAnpRecordInContractRange(
  rec: AnpPriceRecord,
  contractStartStr?: string,
  contractEndStr?: string
): boolean {
  if (!contractStartStr && !contractEndStr) return true;

  const contractStart = parseFlexibleDate(contractStartStr);
  const contractEnd = parseFlexibleDate(contractEndStr);
  if (contractEnd) {
    contractEnd.setHours(23, 59, 59, 999);
  }

  const week = parseWeekRange(rec.period, rec.year || 2026);
  if (week) {
    if (contractStart && week.midDate < contractStart) return false;
    if (contractEnd && week.midDate > contractEnd) return false;
    return true;
  }

  // Fallback baseado no mês/ano do registro
  if (rec.year && rec.month) {
    const monthMid = new Date(rec.year, rec.month - 1, 15, 12, 0, 0);
    if (contractStart && monthMid < contractStart) return false;
    if (contractEnd && monthMid > contractEnd) return false;
    return true;
  }

  return true;
}

/**
 * Filtra a série histórica de preços da ANP mantendo apenas registros
 * compreendidos no intervalo de vigência do contrato informado.
 */
export function filterAnpByContractRange(
  data: AnpPriceRecord[],
  startDate?: string,
  endDate?: string
): AnpPriceRecord[] {
  if (!startDate && !endDate) return data;
  return data.filter((rec) => isAnpRecordInContractRange(rec, startDate, endDate));
}

/**
 * Extrai e consolida os meses únicos em que o gatilho contratual (>= triggerThreshold)
 * ou triggerFired ocorreu no histórico da ANP, ordenados cronologicamente do mais antigo para o mais recente.
 * Opcionalmente filtra pelo intervalo de datas do contrato (startDate a endDate).
 */
export function getTriggerMonthsFromAnp(
  data: AnpPriceRecord[],
  baseP0: number,
  triggerThreshold: number,
  contractStartDate?: string,
  contractEndDate?: string
): TriggerMonthInfo[] {
  const scopedData = filterAnpByContractRange(data, contractStartDate, contractEndDate);
  const monthMap = new Map<string, { year: number; month: number; records: AnpPriceRecord[] }>();

  scopedData.forEach((rec) => {
    const key = `${rec.year}-${String(rec.month).padStart(2, '0')}`;
    if (!monthMap.has(key)) {
      monthMap.set(key, { year: rec.year, month: rec.month, records: [] });
    }
    monthMap.get(key)!.records.push(rec);
  });

  const triggerMonths: TriggerMonthInfo[] = [];

  monthMap.forEach(({ year, month, records }) => {
    const triggerWeeks = records.filter((r) => {
      if (baseP0 <= 0) return Boolean(r.triggerFired);
      const delta = (r.dieselS10Price - baseP0) / baseP0;
      return delta >= triggerThreshold;
    });

    if (triggerWeeks.length > 0) {
      const deltas = records.map((r) => ((r.dieselS10Price - baseP0) / baseP0) * 100);
      const avgDelta = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      const maxDelta = Math.max(...deltas);
      const monthName = MONTH_NAMES_FULL[month - 1] || `Mês ${month}`;

      triggerMonths.push({
        periodMonth: `${monthName}/${year}`,
        year,
        month,
        avgDelta: Number(avgDelta.toFixed(2)),
        maxDelta: Number(maxDelta.toFixed(2)),
        triggerWeeks: triggerWeeks.length,
        totalWeeks: records.length,
      });
    }
  });

  // Ordenação cronológica (do mais antigo para o mais recente)
  triggerMonths.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });

  return triggerMonths;
}

/**
 * Constrói ou sincroniza a lista de competências retroativas com base nos meses
 * de disparo de gatilho apontados pelo sistema.
 * Preserva quilometragens já digitadas pelo usuário para os meses correspondentes.
 * Define 0 como padrão para KM Prancha e KM Plataforma.
 */
export function buildSyncedRetroEntries(
  triggerMonths: TriggerMonthInfo[],
  existingEntries: RetroactiveSimulation[] = []
): RetroactiveSimulation[] {
  const existingMap = new Map<string, RetroactiveSimulation>();
  existingEntries.forEach((entry) => {
    existingMap.set(entry.periodMonth.toLowerCase().trim(), entry);
  });

  return triggerMonths.map((tm) => {
    const existing = existingMap.get(tm.periodMonth.toLowerCase().trim());
    return {
      periodMonth: tm.periodMonth,
      kmPrancha: existing ? existing.kmPrancha : 0,
      kmPlataforma: existing ? existing.kmPlataforma : 0,
      triggerFired: true,
      deltaPercent: tm.maxDelta,
      isAutoDetected: true,
    };
  });
}

function getRecordSortTimestamp(rec: AnpPriceRecord): number {
  const range = parseWeekRange(rec.period, rec.year || 2026);
  if (range) return range.endDate.getTime();
  return new Date(rec.year || 2026, (rec.month || 1) - 1, 1).getTime();
}

function resolveRecordScopeKey(rec: AnpPriceRecord): 'MS' | 'TRES_LAGOAS' {
  if (rec.scope === 'TRES_LAGOAS') return 'TRES_LAGOAS';
  if (rec.scope === 'MS') return 'MS';
  const muni = `${rec.municipio || ''} ${rec.subRegion || ''} ${rec.id || ''}`.toUpperCase();
  if (muni.includes('TRÊS LAGOAS') || muni.includes('TRES LAGOAS') || muni.includes('-TL-')) {
    return 'TRES_LAGOAS';
  }
  return 'MS';
}

/**
 * Mescla registros da ANP (ex.: vindos do Supabase/API + histórico base local),
 * desduplicando por (escopo + período) com prioridade para os registros novos,
 * e ordena cronologicamente do mais recente para o mais antigo.
 */
export function mergeAndSortAnpRecords(
  incoming: AnpPriceRecord[],
  existing: AnpPriceRecord[]
): AnpPriceRecord[] {
  const byKey = new Map<string, AnpPriceRecord>();

  // Primeiro adiciona o histórico existente (fallback)
  for (const rec of existing) {
    if (!rec || !rec.period) continue;
    const key = `${resolveRecordScopeKey(rec)}|${rec.period.trim().toLowerCase()}`;
    byKey.set(key, rec);
  }

  // Depois sobrescreve/adiciona com os registros vindos do Supabase/ANP oficial
  for (const rec of incoming) {
    if (!rec || !rec.period) continue;
    const key = `${resolveRecordScopeKey(rec)}|${rec.period.trim().toLowerCase()}`;
    byKey.set(key, rec);
  }

  return Array.from(byKey.values()).sort(
    (a, b) => getRecordSortTimestamp(b) - getRecordSortTimestamp(a)
  );
}
