import * as XLSX from 'xlsx';
import { supabase } from './supabaseClient';
import {
  ALL_INITIAL_ANP_HISTORY,
  INITIAL_ANP_HISTORY,
  getAnpHistoryByScope,
} from './anpHistoryData';
import { sanitizeSpreadsheetText } from './spreadsheetSecurity';
import { ContractConfig, ScenarioResult, RetroactiveSimulation, AnpPriceRecord } from './types';

/**
 * Interface padronizada que espelha as colunas oficiais do Levantamento de Preços de Combustíveis (LPC) da ANP
 */
export interface AnpOfficialExcelRow {
  dataInicial: string; // DD/MM/YYYY
  dataFinal: string; // DD/MM/YYYY
  regiao: string; // CENTRO OESTE
  estado: string; // MATO GROSSO DO SUL
  municipio: string; // MATO GROSSO DO SUL (ESTADO) ou TRÊS LAGOAS
  produto: string; // OLEO DIESEL S10
  postosPesquisados: number; // Inteiro
  unidadeMedida: string; // R$ / litro
  precoMedioRevenda: number; // Float (2 casas)
  desvioPadrao: number; // Float (3 casas)
  precoMinimo: number; // Float (2 casas)
  precoMaximo: number; // Float (2 casas)
  margemMedia: number; // Float (3 casas)
  coefVariacao: number; // Float (4 casas)
}

/**
 * Interface para consolidados mensais usados nas Abas 1 e 2
 */
export interface MonthlyScopeData {
  competencia: string; // MM/AAAA
  ano: number;
  mes: number;
  mesNome: string;
  semanasCount: number;
  precoMedio: number;
  minPrice: number;
  maxPrice: number;
  baseP0: number;
  deltaPercent: number; // Valor decimal, ex: 0.2349 para 23.49%
  triggerFired: boolean;
}

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

/**
 * Converte data ISO (YYYY-MM-DD) para formato brasileiro DD/MM/YYYY
 */
function toBrDate(isoOrDateStr: string): string {
  if (!isoOrDateStr) return '';
  const clean = isoOrDateStr.trim();
  if (clean.includes('/')) return clean;
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return clean;
}

/**
 * Extrai Data Inicial e Data Final do texto de período da série (ex.: "25/10 a 31/10/2026")
 */
function parsePeriodDates(period: string, defaultYear = 2026): { dataInicial: string; dataFinal: string } {
  if (period.includes(' a ')) {
    const [p1, p2] = period.split(' a ').map((s) => s.trim());
    let dataFinal = p2;
    if (dataFinal.split('/').length === 2) {
      dataFinal = `${dataFinal}/${defaultYear}`;
    }
    let dataInicial = p1;
    if (dataInicial.split('/').length === 2) {
      const m1 = parseInt(dataInicial.split('/')[1], 10);
      const m2 = parseInt(dataFinal.split('/')[1], 10);
      const y1 = m1 === 12 && m2 === 1 ? defaultYear - 1 : defaultYear;
      dataInicial = `${dataInicial}/${y1}`;
    }
    return { dataInicial, dataFinal };
  }
  return { dataInicial: `01/01/${defaultYear}`, dataFinal: `07/01/${defaultYear}` };
}

/**
 * Extrai quantidade de postos do texto subRegion ou notas
 */
function extractPostos(text?: string, fallback = 33): number {
  if (!text) return fallback;
  const match = text.match(/(\d+)\s*Postos/i);
  return match ? parseInt(match[1], 10) : fallback;
}

/**
 * Consulta o Supabase filtrando exclusivamente o ano de 2026 para combustíveis Diesel
 */
export async function querySupabaseAnp2026(): Promise<AnpOfficialExcelRow[] | null> {
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from('historico_anp')
      .select('*')
      .gte('data_inicio_semana', '2026-01-01')
      .order('data_inicio_semana', { ascending: true });

    if (error || !data || data.length === 0) {
      return null;
    }

    // Filtrar apenas registros de diesel
    const dieselRows = data.filter((row: any) => {
      const prod = String(row.produto || '').toUpperCase();
      return prod.includes('DIESEL');
    });

    if (dieselRows.length === 0) return null;

    return dieselRows.map((r: any) => {
      const precoMedio = Number(Number(r.preco_medio_revenda).toFixed(2));
      const precoMin = Number(Number(r.preco_minimo ?? precoMedio).toFixed(2));
      const precoMax = Number(Number(r.preco_maximo ?? precoMedio).toFixed(2));
      const postos = Number(r.postos_pesquisados || 30);
      const desvio = r.desvio_padrao
        ? Number(Number(r.desvio_padrao).toFixed(3))
        : Number(((precoMax - precoMin) / 4.2).toFixed(3));
      const margem = r.margem_media
        ? Number(Number(r.margem_media).toFixed(3))
        : Number((precoMedio * 0.088).toFixed(3));
      const coef = r.coef_variacao
        ? Number(Number(r.coef_variacao).toFixed(4))
        : Number((desvio / precoMedio).toFixed(4));

      const isTresLagoas =
        String(r.municipio || '').toUpperCase().includes('TRÊS LAGOAS') ||
        String(r.municipio || '').toUpperCase().includes('TRES LAGOAS');

      return {
        dataInicial: toBrDate(r.data_inicio_semana),
        dataFinal: toBrDate(r.data_fim_semana),
        regiao: r.regiao || 'CENTRO OESTE',
        estado: r.estado || 'MATO GROSSO DO SUL',
        municipio: isTresLagoas ? 'TRÊS LAGOAS' : 'MATO GROSSO DO SUL (ESTADO)',
        produto: r.produto || 'OLEO DIESEL S10',
        postosPesquisados: postos,
        unidadeMedida: r.unidade_medida || 'R$ / litro',
        precoMedioRevenda: precoMedio,
        desvioPadrao: desvio,
        precoMinimo: precoMin,
        precoMaximo: precoMax,
        margemMedia: margem,
        coefVariacao: coef,
      };
    });
  } catch (err) {
    console.warn('Falha na query Supabase historico_anp:', err);
    return null;
  }
}

/**
 * Constrói a lista oficial consolidada de 2026 integrando dados do Estado (MS) e de Três Lagoas - MS
 */
export function buildConsolidatedRows2026(
  baseRecords: AnpPriceRecord[] = ALL_INITIAL_ANP_HISTORY,
  dbRows?: AnpOfficialExcelRow[] | null
): AnpOfficialExcelRow[] {
  if (dbRows && dbRows.length > 0) {
    return dbRows;
  }

  const getWeekNum = (id: string) => parseInt(String(id).replace(/\D/g, ''), 10) || 0;
  const msRecords = getAnpHistoryByScope('MS', baseRecords)
    .filter((r) => r.year === 2026)
    .sort((a, b) => getWeekNum(a.id) - getWeekNum(b.id));

  const hasExplicitTl = baseRecords.some(
    (r) =>
      r.scope === 'TRES_LAGOAS' ||
      r.municipio?.toUpperCase().includes('TRÊS LAGOAS') ||
      r.municipio?.toUpperCase().includes('TRES LAGOAS') ||
      r.id?.includes('-tl-')
  );
  const tlRecords = hasExplicitTl
    ? baseRecords
        .filter(
          (r) =>
            r.year === 2026 &&
            (r.scope === 'TRES_LAGOAS' ||
              r.municipio?.toUpperCase().includes('TRÊS LAGOAS') ||
              r.municipio?.toUpperCase().includes('TRES LAGOAS') ||
              r.id?.includes('-tl-'))
        )
        .sort((a, b) => getWeekNum(a.id) - getWeekNum(b.id))
    : [];

  const tlByPeriod = new Map<string, AnpPriceRecord>();
  tlRecords.forEach((r) => tlByPeriod.set(r.period, r));

  const rows: AnpOfficialExcelRow[] = [];

  msRecords.forEach((rec) => {
    const { dataInicial, dataFinal } = parsePeriodDates(rec.period, 2026);
    const postosEstado = extractPostos(rec.subRegion, 33);
    const precoMedioEstado = Number(rec.dieselS10Price.toFixed(2));
    const precoMinEstado = Number(rec.minPrice.toFixed(2));
    const precoMaxEstado = Number(rec.maxPrice.toFixed(2));
    const safeMedioEst = Math.max(0.01, precoMedioEstado);
    const desvioEstado = Number(((precoMaxEstado - precoMinEstado) / 4.2).toFixed(3));
    const margemEstado = Number((precoMedioEstado * 0.088).toFixed(3));
    const coefEstado = Number((desvioEstado / safeMedioEst).toFixed(4));

    rows.push({
      dataInicial,
      dataFinal,
      regiao: 'CENTRO OESTE',
      estado: 'MATO GROSSO DO SUL',
      municipio: 'MATO GROSSO DO SUL (ESTADO)',
      produto: 'OLEO DIESEL S10',
      postosPesquisados: postosEstado,
      unidadeMedida: 'R$ / litro',
      precoMedioRevenda: precoMedioEstado,
      desvioPadrao: desvioEstado,
      precoMinimo: precoMinEstado,
      precoMaximo: precoMaxEstado,
      margemMedia: margemEstado,
      coefVariacao: coefEstado,
    });

    const tlRec = tlByPeriod.get(rec.period);
    if (tlRec) {
      const precoMedioTL = Number(tlRec.dieselS10Price.toFixed(2));
      const precoMinTL = Number(tlRec.minPrice.toFixed(2));
      const precoMaxTL = Number(tlRec.maxPrice.toFixed(2));
      const safeMedioTL = Math.max(0.01, precoMedioTL);
      const desvioTL = Number(((precoMaxTL - precoMinTL) / 4.1).toFixed(3));
      const margemTL = Number((precoMedioTL * 0.089).toFixed(3));
      const coefTL = Number((desvioTL / safeMedioTL).toFixed(4));

      rows.push({
        dataInicial,
        dataFinal,
        regiao: 'CENTRO OESTE',
        estado: 'MATO GROSSO DO SUL',
        municipio: 'TRÊS LAGOAS',
        produto: 'OLEO DIESEL S10',
        postosPesquisados: extractPostos(tlRec.subRegion, 8),
        unidadeMedida: 'R$ / litro',
        precoMedioRevenda: precoMedioTL,
        desvioPadrao: desvioTL,
        precoMinimo: precoMinTL,
        precoMaximo: precoMaxTL,
        margemMedia: margemTL,
        coefVariacao: coefTL,
      });
    }
  });

  return rows;
}

/**
 * Calcula consolidados mensais de 2026 para MS e Três Lagoas
 */
export function calculateMonthlyAggregates(
  baseRecords: AnpPriceRecord[] = ALL_INITIAL_ANP_HISTORY,
  baseP0 = 5.96,
  thresholdPct = 8.0
): { mensalMs: MonthlyScopeData[]; mensalTl: MonthlyScopeData[] } {
  const safeP0 = Math.max(0.01, baseP0);
  const msRecords2026 = getAnpHistoryByScope('MS', baseRecords).filter((r) => r.year === 2026);
  const tlRecords2026 = getAnpHistoryByScope('TRES_LAGOAS', baseRecords).filter(
    (r) => r.year === 2026
  );

  const mapMs = new Map<number, AnpPriceRecord[]>();
  msRecords2026.forEach((rec) => {
    if (!mapMs.has(rec.month)) mapMs.set(rec.month, []);
    mapMs.get(rec.month)!.push(rec);
  });

  const mapTl = new Map<number, AnpPriceRecord[]>();
  tlRecords2026.forEach((rec) => {
    if (!mapTl.has(rec.month)) mapTl.set(rec.month, []);
    mapTl.get(rec.month)!.push(rec);
  });

  const mensalMs: MonthlyScopeData[] = [];
  const mensalTl: MonthlyScopeData[] = [];

  const sortedMonths = Array.from(mapMs.keys()).sort((a, b) => a - b);

  sortedMonths.forEach((m) => {
    const weeks = mapMs.get(m)!;
    const count = weeks.length;
    const comp = `${String(m).padStart(2, '0')}/2026`;

    const avgMs = weeks.reduce((acc, w) => acc + w.dieselS10Price, 0) / count;
    const minMs = Math.min(...weeks.map((w) => w.minPrice));
    const maxMs = Math.max(...weeks.map((w) => w.maxPrice));
    const deltaMs = (avgMs - safeP0) / safeP0;

    mensalMs.push({
      competencia: comp,
      ano: 2026,
      mes: m,
      mesNome: MONTH_NAMES_PT[m - 1],
      semanasCount: count,
      precoMedio: Number(avgMs.toFixed(3)),
      minPrice: Number(minMs.toFixed(3)),
      maxPrice: Number(maxMs.toFixed(3)),
      baseP0: Number(safeP0.toFixed(3)),
      deltaPercent: Number(deltaMs.toFixed(6)),
      triggerFired: deltaMs * 100 >= thresholdPct,
    });

    const tlWeeks = mapTl.get(m) || [];
    if (tlWeeks.length > 0) {
      const tlCount = tlWeeks.length;
      const avgTl = tlWeeks.reduce((acc, w) => acc + w.dieselS10Price, 0) / tlCount;
      const minTl = Math.min(...tlWeeks.map((w) => w.minPrice));
      const maxTl = Math.max(...tlWeeks.map((w) => w.maxPrice));
      const deltaTl = (avgTl - safeP0) / safeP0;

      mensalTl.push({
        competencia: comp,
        ano: 2026,
        mes: m,
        mesNome: MONTH_NAMES_PT[m - 1],
        semanasCount: tlCount,
        precoMedio: Number(avgTl.toFixed(3)),
        minPrice: Number(minTl.toFixed(3)),
        maxPrice: Number(maxTl.toFixed(3)),
        baseP0: Number(safeP0.toFixed(3)),
        deltaPercent: Number(deltaTl.toFixed(6)),
        triggerFired: deltaTl * 100 >= thresholdPct,
      });
    }
  });

  return { mensalMs, mensalTl };
}

/**
 * Constrói a Worksheet da Aba 1: "Histórico e Variações"
 */
export function buildHistoricoEVariacoesSheet(
  mensalMs: MonthlyScopeData[],
  mensalTl: MonthlyScopeData[]
): XLSX.WorkSheet {
  const aoa: any[][] = [];

  // Linha 1: Título
  aoa.push(['HISTÓRICO MENSAL E VARIAÇÕES DE PREÇOS ANP DIESEL S-10 (2026)']);
  // Linha 2: Subtítulo
  aoa.push(['Comparativo Geográfico: Estado de Mato Grosso do Sul (MS) vs Município de Três Lagoas (MS)']);
  // Linha 3: Vazia
  aoa.push([]);

  // Linha 4: Banners de Seção
  aoa.push([
    '1. ESTADO DE MATO GROSSO DO SUL (MS) - SÉRIE CONSOLIDADA',
    '', '', '', '', '', '',
    '2. MUNICÍPIO DE TRÊS LAGOAS (MS) - SÉRIE LOCAL',
  ]);

  // Linha 5: Cabeçalhos das duas tabelas
  const tableHeaders = [
    'Mês / Competência',
    'Preço Diesel S-10 Médio (R$/L)',
    'Mínimo (R$/L)',
    'Máximo (R$/L)',
    'Preço Base Contrato P0 (R$/L)',
    'Variação ΔD (%)',
  ];

  aoa.push([
    ...tableHeaders,
    '', // Separador Coluna G
    ...tableHeaders,
  ]);

  // Linhas 6+: Dados das duas tabelas
  for (let i = 0; i < mensalMs.length; i++) {
    const ms = mensalMs[i];
    const tl = mensalTl[i];

    aoa.push([
      ms.competencia,
      ms.precoMedio,
      ms.minPrice,
      ms.maxPrice,
      ms.baseP0,
      ms.deltaPercent,
      '', // Separador Coluna G
      tl ? tl.competencia : '—',
      tl ? tl.precoMedio : '',
      tl ? tl.minPrice : '',
      tl ? tl.maxPrice : '',
      tl ? tl.baseP0 : '',
      tl ? tl.deltaPercent : '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Formatação explícita de tipos numéricos e máscaras de moeda/percentual
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let R = 5; R <= range.e.r; ++R) {
    // Tabela MS (Colunas B, C, D, E -> R$ #,##0.000; Coluna F -> 0.00%)
    for (let c = 1; c <= 4; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c })];
      if (cell && typeof cell.v === 'number') {
        cell.t = 'n';
        cell.z = '"R$ "#,##0.000';
      }
    }
    const cellDeltaMs = ws[XLSX.utils.encode_cell({ r: R, c: 5 })];
    if (cellDeltaMs && typeof cellDeltaMs.v === 'number') {
      cellDeltaMs.t = 'n';
      cellDeltaMs.z = '0.00%';
    }

    // Tabela Três Lagoas (Colunas I, J, K, L -> R$ #,##0.000; Coluna M -> 0.00%)
    for (let c = 8; c <= 11; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c })];
      if (cell && typeof cell.v === 'number') {
        cell.t = 'n';
        cell.z = '"R$ "#,##0.000';
      }
    }
    const cellDeltaTl = ws[XLSX.utils.encode_cell({ r: R, c: 12 })];
    if (cellDeltaTl && typeof cellDeltaTl.v === 'number') {
      cellDeltaTl.t = 'n';
      cellDeltaTl.z = '0.00%';
    }
  }

  // Larguras das colunas
  ws['!cols'] = [
    { wch: 18 }, // A: Mês / Competência
    { wch: 24 }, // B: Preço Médio
    { wch: 16 }, // C: Mínimo
    { wch: 16 }, // D: Máximo
    { wch: 24 }, // E: Preço Base P0
    { wch: 16 }, // F: Variação ΔD (%)
    { wch: 4 },  // G: Separador
    { wch: 18 }, // H: Mês / Competência
    { wch: 24 }, // I: Preço Médio
    { wch: 16 }, // J: Mínimo
    { wch: 16 }, // K: Máximo
    { wch: 24 }, // L: Preço Base P0
    { wch: 16 }, // M: Variação ΔD (%)
  ];

  return ws;
}

/**
 * Constrói a Worksheet da Aba 2: "Base ANP 2026" (estrutura analítica)
 */
export function buildBaseAnp2026Sheet(
  mensalMs: MonthlyScopeData[],
  cliente = 'CASAGRANDE',
  faseContrato = 'Vigente',
  thresholdPct = 8.0
): XLSX.WorkSheet {
  const aoa: any[][] = [];

  const safeCliente = sanitizeSpreadsheetText(cliente.toUpperCase(), 120);
  const safeFase = sanitizeSpreadsheetText(faseContrato, 120);

  // Metadados
  aoa.push([`HISTÓRICO MENSAL CONSOLIDADO DE PREÇOS ANP DIESEL S-10 - ${safeCliente}`]);
  aoa.push(['Praça / Região:', 'Mato Grosso do Sul (MS) / Três Lagoas']);
  aoa.push(['Contrato / Fase:', safeFase]);
  aoa.push(['Data da Exportação:', new Date().toLocaleDateString('pt-BR')]);
  aoa.push(['Modo de Visualização:', 'Consolidado Mensal (Competências de 2026)']);
  aoa.push([]);

  // Cabeçalhos
  const headers = [
    'Mês / Competência',
    'Ano',
    'Mês',
    'Semanas Consolidadas',
    'Diesel S-10 Médio (R$/L)',
    'Mínimo (R$/L)',
    'Máximo (R$/L)',
    'Preço Base Contrato P0 (R$/L)',
    'Variação ΔD (%)',
    'Status do Gatilho',
    'Boletim / Origem',
    'Notas e Homologações',
  ];
  aoa.push(headers);

  // Ordenação decrescente: mês mais recente no topo
  const ordenado = [...mensalMs].sort((a, b) => {
    if (a.ano !== b.ano) return b.ano - a.ano;
    return b.mes - a.mes;
  });

  const thresholdLabel = Number.isInteger(Math.round(thresholdPct * 100) / 100)
    ? String(Math.round(thresholdPct * 100) / 100)
    : String(Number(thresholdPct.toFixed(2)));

  ordenado.forEach((item) => {
    const statusGatilho = item.triggerFired
      ? `GATILHO DISPARADO (≥${thresholdLabel}%)`
      : `DENTRO DO LIMIAR (<${thresholdLabel}%)`;

    aoa.push([
      item.competencia,
      item.ano,
      item.mes,
      item.semanasCount,
      item.precoMedio,
      item.minPrice,
      item.maxPrice,
      item.baseP0,
      item.deltaPercent,
      statusGatilho,
      `Consolidado Mensal ANP (${item.semanasCount} semanas)`,
      `Média consolidada oficial da ANP para ${item.mesNome}/${item.ano} apurada sobre ${item.semanasCount} semanas.`,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Formatação explícita de tipos numéricos e máscaras de moeda/percentual
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let R = 7; R <= range.e.r; ++R) {
    // Ano (Coluna B / idx 1)
    const cellAno = ws[XLSX.utils.encode_cell({ r: R, c: 1 })];
    if (cellAno && typeof cellAno.v === 'number') { cellAno.t = 'n'; cellAno.z = '0'; }

    // Mês (Coluna C / idx 2)
    const cellMes = ws[XLSX.utils.encode_cell({ r: R, c: 2 })];
    if (cellMes && typeof cellMes.v === 'number') { cellMes.t = 'n'; cellMes.z = '0'; }

    // Semanas (Coluna D / idx 3)
    const cellSem = ws[XLSX.utils.encode_cell({ r: R, c: 3 })];
    if (cellSem && typeof cellSem.v === 'number') { cellSem.t = 'n'; cellSem.z = '#,##0'; }

    // Preços (Colunas E, F, G, H / idx 4, 5, 6, 7)
    for (let c = 4; c <= 7; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c })];
      if (cell && typeof cell.v === 'number') { cell.t = 'n'; cell.z = '"R$ "#,##0.00'; }
    }

    // Variação ΔD (%) (Coluna I / idx 8)
    const cellDelta = ws[XLSX.utils.encode_cell({ r: R, c: 8 })];
    if (cellDelta && typeof cellDelta.v === 'number') { cellDelta.t = 'n'; cellDelta.z = '0.00%'; }
  }

  // Larguras de Colunas
  ws['!cols'] = [
    { wch: 18 }, // A: Mês / Competência
    { wch: 10 }, // B: Ano
    { wch: 10 }, // C: Mês
    { wch: 22 }, // D: Semanas Consolidadas
    { wch: 24 }, // E: Diesel S-10 Médio
    { wch: 16 }, // F: Mínimo
    { wch: 16 }, // G: Máximo
    { wch: 26 }, // H: Preço Base P0
    { wch: 18 }, // I: Variação ΔD (%)
    { wch: 26 }, // J: Status do Gatilho
    { wch: 32 }, // K: Boletim / Origem
    { wch: 50 }, // L: Notas e Homologações
  ];

  return ws;
}

/**
 * Constrói a Worksheet da Aba 3: "Histórico Planilha ANP" (Padrão Oficial 14 Colunas)
 */
export function buildAnpOfficialSheet(rows: AnpOfficialExcelRow[]): XLSX.WorkSheet {
  const anpHeaders = [
    'Data Inicial',
    'Data Final',
    'Região',
    'Estado',
    'Município',
    'Produto',
    'Número de Postos Pesquisados',
    'Unidade de Medida',
    'Preço Médio Revenda',
    'Desvio Padrão',
    'Preço Mínimo',
    'Preço Máximo',
    'Margem Média',
    'Coef de Variação',
  ];

  const aoaData: any[][] = [
    anpHeaders,
    ...rows.map((r) => [
      r.dataInicial,
      r.dataFinal,
      r.regiao,
      r.estado,
      r.municipio,
      r.produto,
      r.postosPesquisados,
      r.unidadeMedida,
      r.precoMedioRevenda,
      r.desvioPadrao,
      r.precoMinimo,
      r.precoMaximo,
      r.margemMedia,
      r.coefVariacao,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoaData);

  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let R = 1; R <= range.e.r; ++R) {
    const cellPostos = ws[XLSX.utils.encode_cell({ r: R, c: 6 })];
    if (cellPostos && typeof cellPostos.v === 'number') {
      cellPostos.t = 'n';
      cellPostos.z = '#,##0';
    }

    const cellPrecoMedio = ws[XLSX.utils.encode_cell({ r: R, c: 8 })];
    if (cellPrecoMedio && typeof cellPrecoMedio.v === 'number') {
      cellPrecoMedio.t = 'n';
      cellPrecoMedio.z = '"R$ "#,##0.00';
    }

    const cellDesvio = ws[XLSX.utils.encode_cell({ r: R, c: 9 })];
    if (cellDesvio && typeof cellDesvio.v === 'number') {
      cellDesvio.t = 'n';
      cellDesvio.z = '#,##0.000';
    }

    const cellPrecoMin = ws[XLSX.utils.encode_cell({ r: R, c: 10 })];
    if (cellPrecoMin && typeof cellPrecoMin.v === 'number') {
      cellPrecoMin.t = 'n';
      cellPrecoMin.z = '"R$ "#,##0.00';
    }

    const cellPrecoMax = ws[XLSX.utils.encode_cell({ r: R, c: 11 })];
    if (cellPrecoMax && typeof cellPrecoMax.v === 'number') {
      cellPrecoMax.t = 'n';
      cellPrecoMax.z = '"R$ "#,##0.00';
    }

    const cellMargem = ws[XLSX.utils.encode_cell({ r: R, c: 12 })];
    if (cellMargem && typeof cellMargem.v === 'number') {
      cellMargem.t = 'n';
      cellMargem.z = '#,##0.000';
    }

    const cellCoef = ws[XLSX.utils.encode_cell({ r: R, c: 13 })];
    if (cellCoef && typeof cellCoef.v === 'number') {
      cellCoef.t = 'n';
      cellCoef.z = '0.0000';
    }
  }

  ws['!cols'] = [
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 25 },
    { wch: 30 },
    { wch: 20 },
    { wch: 28 },
    { wch: 18 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
  ];

  return ws;
}

/**
 * Cria a planilha oficial completa com as 3 abas estruturadas:
 * - Aba 1: 'Histórico e Variações'
 * - Aba 2: 'Base ANP 2026'
 * - Aba 3: 'Histórico Planilha ANP'
 */
export function buildExtendedAnpWorkbook(
  rows: AnpOfficialExcelRow[],
  baseRecords: AnpPriceRecord[] = INITIAL_ANP_HISTORY,
  baseP0 = 5.96,
  cliente = 'CASAGRANDE',
  faseContrato = 'Vigente',
  thresholdPct = 8.0
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  // Calcular consolidados mensais
  const { mensalMs, mensalTl } = calculateMonthlyAggregates(baseRecords, baseP0, thresholdPct);

  // 1. Aba 1: Histórico e Variações
  const ws1 = buildHistoricoEVariacoesSheet(mensalMs, mensalTl);
  XLSX.utils.book_append_sheet(wb, ws1, 'Histórico e Variações');

  // 2. Aba 2: Base ANP 2026
  const ws2 = buildBaseAnp2026Sheet(mensalMs, cliente, faseContrato, thresholdPct);
  XLSX.utils.book_append_sheet(wb, ws2, 'Base ANP 2026');

  // 3. Aba 3: Histórico Planilha ANP
  const ws3 = buildAnpOfficialSheet(rows);
  XLSX.utils.book_append_sheet(wb, ws3, 'Histórico Planilha ANP');

  return wb;
}

/**
 * Mantido para compatibilidade retroativa
 */
export function buildAnpOfficialWorkbook(rows: AnpOfficialExcelRow[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const ws = buildAnpOfficialSheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Histórico Planilha ANP');
  return wb;
}

/**
 * Função principal disparada pelo botão "Exportar Excel" no topo da página.
 * Tenta exportar via API com openpyxl (com gráficos nativos LineChart) e faz fallback client-side seguro.
 */
export async function exportContractToExcel(
  config?: ContractConfig,
  _currentScenario?: ScenarioResult,
  _sensitivityList?: ScenarioResult[],
  _retroEntries?: RetroactiveSimulation[],
  _totalsRetro?: {
    totalKmPrancha: number;
    totalKmPlataforma: number;
    retroPrancha: number;
    retroPlataforma: number;
    totalRetro: number;
  },
  anpHistory?: AnpPriceRecord[]
): Promise<void> {
  const baseP0 = config?.baseP0 ?? 5.96;
  const cliente = config?.client ?? 'CASAGRANDE';
  const fase = config?.phaseName || config?.contractNumber || 'Vigente';
  const threshold = (config?.triggerThreshold ? config.triggerThreshold * 100 : 8.0);
  const dataIso = new Date().toISOString().slice(0, 10);
  const filename = `Historico_Oficial_ANP_2026_Diesel_MS_Tres_Lagoas_${dataIso}.xlsx`;

  // 1. Tentar exportar via Endpoint Serverless (Python Openpyxl com Gráficos LineChart Nativos)
  try {
    const res = await fetch('/api/export-excel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseP0,
        cliente,
        fase,
        threshold,
        anpHistory: anpHistory || INITIAL_ANP_HISTORY,
      }),
    });

    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 1000) {
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
        return;
      }
    }
  } catch (apiErr) {
    console.warn('[Export Excel] API call falhou, usando gerador client-side fallback:', apiErr);
  }

  // 2. Fallback Client-side caso o backend não esteja acessível
  const dbRows = await querySupabaseAnp2026();
  const rows = buildConsolidatedRows2026(anpHistory || INITIAL_ANP_HISTORY, dbRows);
  const wb = buildExtendedAnpWorkbook(
    rows,
    anpHistory || INITIAL_ANP_HISTORY,
    baseP0,
    cliente,
    fase,
    threshold
  );

  XLSX.writeFile(wb, filename);
}
