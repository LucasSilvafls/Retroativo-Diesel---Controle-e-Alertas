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
 * Extrai e consolida os meses únicos em que o gatilho contratual (>= triggerThreshold)
 * ou triggerFired ocorreu no histórico da ANP, ordenados cronologicamente do mais antigo para o mais recente.
 */
export function getTriggerMonthsFromAnp(
  data: AnpPriceRecord[],
  baseP0: number,
  triggerThreshold: number
): TriggerMonthInfo[] {
  const monthMap = new Map<string, { year: number; month: number; records: AnpPriceRecord[] }>();

  data.forEach((rec) => {
    const key = `${rec.year}-${String(rec.month).padStart(2, '0')}`;
    if (!monthMap.has(key)) {
      monthMap.set(key, { year: rec.year, month: rec.month, records: [] });
    }
    monthMap.get(key)!.records.push(rec);
  });

  const triggerMonths: TriggerMonthInfo[] = [];

  monthMap.forEach(({ year, month, records }) => {
    const triggerWeeks = records.filter((r) => {
      const delta = (r.dieselS10Price - baseP0) / baseP0;
      return delta >= triggerThreshold || r.triggerFired;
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
