import * as XLSX from 'xlsx';
import {
  AnpScopeData,
  AuditRecord,
  Contract,
  TariffComputation,
  formatAnpPeriodRange,
  formatBrl,
  formatContractVigency,
  formatDec,
  formatPointMonthYear,
  formatSignedBrl,
  formatSignedPct,
  isContractVigenciaAtiva,
} from './contracts-data';
import { sanitizeDownloadFilename, sanitizeSpreadsheetText } from './spreadsheetSecurity';

export function exportContractWorkbook(
  contract: Contract,
  anp: AnpScopeData,
  calc: TariffComputation,
  auditRecords: AuditRecord[]
): string {
  const wb = XLSX.utils.book_new();

  const safeClient = sanitizeSpreadsheetText(contract.client, 160);
  const safeCodeText = sanitizeSpreadsheetText(contract.code, 120);
  const safePhase = sanitizeSpreadsheetText(
    `${contract.phase} (${formatContractVigency(contract)})`,
    200
  );
  const safeSource = sanitizeSpreadsheetText(anp.sourceLabel, 160);
  const safeCollectionDate = sanitizeSpreadsheetText(anp.collectionDate, 40);
  const safeP0Date = sanitizeSpreadsheetText(contract.p0Date, 40);

  // Sheet 1: Memória de Cálculo e Tarifas
  const memoriaRows = [
    ['CASAGRANDE GESTÃO CONTRATUAL — MEMÓRIA OFICIAL DE REAJUSTE TARIFÁRIO'],
    [''],
    ['Cliente', safeClient],
    ['Contrato', safeCodeText],
    ['Fase / Vigência', safePhase],
    ['Situação do Contrato', isContractVigenciaAtiva(contract) ? 'Em vigência' : 'Fora de vigência'],
    ['Praça ANP de Referência', safeSource],
    ['Última Coleta ANP', safeCollectionDate],
    ['Situação do Gatilho', calc.trig ? 'Gatilho atingido' : 'Dentro do limiar contratual'],
    [''],
    ['DEMONSTRATIVO FORMAL DE CÁLCULO', 'CRITÉRIO / ORIGEM', 'VALOR APURADO'],
    ['Preço-base do contrato (P0)', `Homologado em ${safeP0Date}`, `${formatBrl(contract.p0)}/L`],
    ['Preço médio atual ANP (P1)', safeSource, `${formatBrl(anp.p1)}/L`],
    [
      'Variação total do diesel (ΔD)',
      `(${formatBrl(anp.p1)} − ${formatBrl(contract.p0)}) ÷ ${formatBrl(contract.p0)}`,
      formatSignedPct(calc.grossPct, 4),
    ],
    [
      'Impacto proporcional na tarifa',
      `ΔD × ${formatDec(contract.w * 100, 2)}% (peso do diesel)`,
      formatSignedPct(calc.netPct, 4),
    ],
    [
      'Reajuste final estimado',
      `Fator multiplicador ${formatDec(calc.mult, 4)}`,
      formatSignedPct(calc.netPct, 2),
    ],
    [''],
    ['APLICAÇÃO NAS TARIFAS POR KM', 'TARIFA VIGENTE', 'NOVA TARIFA ESTIMADA', 'DIFERENÇA POR KM'],
    [
      'Transporte Prancha',
      `${formatBrl(contract.prancha)}/km`,
      `${formatBrl(calc.rp)}/km`,
      `${formatSignedBrl(calc.dp)}/km`,
    ],
    [
      'Transporte Plataforma',
      `${formatBrl(contract.plat)}/km`,
      `${formatBrl(calc.rl)}/km`,
      `${formatSignedBrl(calc.dl)}/km`,
    ],
  ];

  const wsMemoria = XLSX.utils.aoa_to_sheet(memoriaRows);
  wsMemoria['!cols'] = [{ wch: 36 }, { wch: 42 }, { wch: 24 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsMemoria, 'Memória e Tarifas');

  // Sheet 2: Série Histórica ANP
  const anpPeriod = formatAnpPeriodRange(anp.list);
  const anpRows: (string | number)[][] = [
    [`SÉRIE HISTÓRICA ANP DIESEL S-10 (${anpPeriod}) — ${anp.regionLabel}`],
    [`Vigência: ${formatContractVigency(contract)} · Base P0: ${formatBrl(contract.p0)}/L · Gatilho: +${formatDec(calc.thPct, 1)}% (${formatBrl(calc.triggerPrice)}/L)`],
    [''],
    [
      'Competência',
      'Preço Médio ANP (R$/L)',
      'Mínimo (R$/L)',
      'Máximo (R$/L)',
      'Base P0 (R$/L)',
      'Variação vs. P0 (%)',
      'Situação do Gatilho',
    ],
    ...anp.list
      .slice()
      .reverse()
      .map((item) => {
        const pct = ((item.p - contract.p0) / Math.max(0.01, contract.p0)) * 100;
        const over = pct >= calc.thPct;
        return [
          formatPointMonthYear(item),
          Number(item.p.toFixed(2)),
          Number(item.min.toFixed(2)),
          Number(item.max.toFixed(2)),
          Number(contract.p0.toFixed(2)),
          Number(pct.toFixed(2)),
          over ? 'Gatilho atingido' : 'Dentro do limiar',
        ];
      }),
  ];

  const wsAnp = XLSX.utils.aoa_to_sheet(anpRows);
  wsAnp['!cols'] = [
    { wch: 16 },
    { wch: 22 },
    { wch: 15 },
    { wch: 15 },
    { wch: 16 },
    { wch: 20 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAnp, 'Série Histórica ANP');

  // Sheet 3: Histórico de Repactuações
  const auditRows: (string | number)[][] = [
    ['HISTÓRICO DE REPACTUAÇÕES E HOMOLOGAÇÕES'],
    [''],
    ['Protocolo', 'Data de Eficácia', 'Responsável', 'Contrato', 'P0 Anterior (R$/L)', 'Novo P0 (R$/L)', 'Repasse (%)', 'Status'],
    ...auditRecords.map((rec) => [
      sanitizeSpreadsheetText(rec.id, 60),
      sanitizeSpreadsheetText(rec.date, 40),
      sanitizeSpreadsheetText(rec.op, 120),
      sanitizeSpreadsheetText(rec.contractCode, 100),
      Number(rec.from.toFixed(2)),
      Number(rec.to.toFixed(2)),
      Number(rec.net.toFixed(2)),
      'Efetivado',
    ]),
  ];

  const wsAudit = XLSX.utils.aoa_to_sheet(auditRows);
  wsAudit['!cols'] = [
    { wch: 16 },
    { wch: 18 },
    { wch: 24 },
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAudit, 'Histórico Auditoria');

  const safeCode = contract.shortCode
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = sanitizeDownloadFilename(
    `Casagrande_Memoria_${safeCode}_${anp.key}_2026.xlsx`,
    'Casagrande_Memoria_2026.xlsx'
  );
  XLSX.writeFile(wb, filename);
  return filename;
}
