import { AnpPriceRecord, AnpScope } from './types';

export interface SupabaseAnpRow {
  id?: string;
  data_inicio_semana: string;
  data_fim_semana: string;
  regiao?: string | null;
  estado?: string | null;
  municipio?: string | null;
  produto?: string | null;
  preco_medio_revenda: number;
  preco_minimo?: number | null;
  preco_maximo?: number | null;
  postos_pesquisados?: number | null;
  fonte_url?: string | null;
  hash_extracao?: string | null;
}

export function resolveRowScope(row: Pick<SupabaseAnpRow, 'municipio'>): AnpScope {
  const muni = String(row.municipio || '').toUpperCase();
  if (muni.includes('TRÊS LAGOAS') || muni.includes('TRES LAGOAS')) {
    return 'TRES_LAGOAS';
  }
  return 'MS';
}

export function formatPeriodFromIso(startIso: string, endIso: string): string {
  const s = String(startIso || '').slice(0, 10);
  const e = String(endIso || '').slice(0, 10);
  if (s.length < 10 || e.length < 10) return s || e || '';
  const [, sm, sd] = s.split('-');
  const [ey, em, ed] = e.split('-');
  return `${sd}/${sm} a ${ed}/${em}/${ey}`;
}

export function mapSupabaseRowToAnpRecord(
  row: SupabaseAnpRow,
  baseP0 = 5.96,
  triggerThreshold = 0.08
): AnpPriceRecord {
  const scope = resolveRowScope(row);
  const startIso = String(row.data_inicio_semana || '').slice(0, 10);
  const endIso = String(row.data_fim_semana || startIso).slice(0, 10);
  const price = Number(row.preco_medio_revenda);
  const minPrice = Number(row.preco_minimo ?? price);
  const maxPrice = Number(row.preco_maximo ?? price);
  const postos = Number(row.postos_pesquisados || (scope === 'TRES_LAGOAS' ? 8 : 33));
  const deltaPercent = baseP0 > 0 ? ((price - baseP0) / baseP0) * 100 : 0;
  const year = Number(endIso.slice(0, 4)) || 2026;
  const month = Number(endIso.slice(5, 7)) || 1;
  const sourceSheet = row.fonte_url ? row.fonte_url.split('/').pop() || 'resumo_semanal_lpc.xlsx' : 'supabase_historico_anp';

  return {
    id: scope === 'TRES_LAGOAS' ? `anp-db-tl-${startIso}` : `anp-db-ms-${startIso}`,
    period: formatPeriodFromIso(startIso, endIso),
    year,
    month,
    region: 'Mato Grosso do Sul (MS)',
    subRegion:
      scope === 'TRES_LAGOAS'
        ? `Pesquisa Oficial ANP - ${postos} Postos (Três Lagoas)`
        : `Pesquisa Oficial ANP - ${postos} Postos`,
    municipio: scope === 'TRES_LAGOAS' ? 'TRÊS LAGOAS' : 'MATO GROSSO DO SUL (ESTADO)',
    scope,
    dieselS10Price: Number(price.toFixed(4)),
    minPrice: Number(minPrice.toFixed(4)),
    maxPrice: Number(maxPrice.toFixed(4)),
    contractBaseP0: baseP0,
    deltaPercent: Number(deltaPercent.toFixed(2)),
    triggerFired: deltaPercent >= triggerThreshold * 100,
    notes:
      scope === 'TRES_LAGOAS'
        ? `Sincronizado via Portal Oficial ANP (Três Lagoas - ${postos} postos)`
        : `Sincronizado via Portal Oficial ANP (Estado de MS - ${postos} postos)`,
    sourceSheet,
  };
}

export function extractStartDateFromAnpUrl(url: string): string | null {
  // Ex: resumo_semanal_lpc_2026_11_29-2026_12_05.xlsx ou 2026-11-29
  const m = url.match(/(202\d)[_-](\d{2})[_-](\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}
