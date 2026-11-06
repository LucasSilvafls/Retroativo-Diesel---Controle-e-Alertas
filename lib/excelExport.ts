import * as XLSX from 'xlsx';
import { ContractConfig, ScenarioResult, RetroactiveSimulation, AnpPriceRecord } from './types';

export function exportContractToExcel(
  config: ContractConfig,
  currentScenario: ScenarioResult,
  sensitivityList: ScenarioResult[],
  retroEntries: RetroactiveSimulation[],
  totalsRetro: {
    totalKmPrancha: number;
    totalKmPlataforma: number;
    retroPrancha: number;
    retroPlataforma: number;
    totalRetro: number;
  },
  anpHistory?: AnpPriceRecord[]
) {
  const wb = XLSX.utils.book_new();

  // 1. Sheet: Memoria_Calculo
  const memoriaData = [
    ['CASAGRANDE LOCAÇÕES E TRANSPORTES - DOSSIÊ DE REAJUSTE TARIFÁRIO'],
    ['Cliente:', config.client],
    ['Contrato:', config.contractNumber],
    ['Unidade / Praça:', config.location],
    ['Data do Relatório:', new Date().toLocaleDateString('pt-BR')],
    ['Fonte ANP:', config.anpSource],
    [],
    ['PARÂMETROS CONTRATUAIS', 'VALOR / ÍNDICE', 'OBSERVAÇÕES AUDITORIA'],
    ['Preço Base Vigente (P0)', `R$ ${config.baseP0.toFixed(2)} /L`, `Data Base: ${config.baseDate}`],
    ['Preço Apurado Atual (P1)', `R$ ${config.currentP1.toFixed(2)} /L`, `Apuração ANP MS: ${config.currentDate}`],
    ['Variação Bruta do Diesel (ΔD)', `${(currentScenario.deltaGross * 100).toFixed(4)}%`, '(P1 - P0) / P0'],
    ['Gatilho Contratual (Limiar)', `${(config.triggerThreshold * 100).toFixed(2)}%`, currentScenario.isTrigger ? 'DISPARADO (ΔD >= 8%)' : 'EM ESPERA'],
    ['Peso do Diesel na Composição', `${(config.dieselWeight * 100).toFixed(2)}%`, 'Cláusula 7.2 (Frota Florestal)'],
    ['Impacto Ponderado Puro Combustível', `${(currentScenario.deltaWeighted * 100).toFixed(4)}%`, 'ΔD × 37,02%'],
    ['Componentes Adicionais Acordados', `${(config.additionalComponents * 100).toFixed(4)}%`, 'Insumos & Lubrificantes (Fixo)'],
    ['REAJUSTE FINAL HOMOLOGADO', `${(currentScenario.deltaApproved * 100).toFixed(2)}%`, '8,075% + 0,65% = 8,72%'],
    ['Fator Multiplicador Aplicado', currentScenario.multiplier.toFixed(4), '1 + Reajuste'],
    [],
    ['TARIFAS CONTRATUAIS REAJUSTADAS (POR KM RODADO)'],
    ['Tipo de Transporte', 'Tarifa Vigente (P0)', 'Fator Multiplicador', 'Nova Tarifa (P1)', 'Diferença Unitária (+R$/km)'],
    [
      config.tariffs.prancha.name,
      `R$ ${config.tariffs.prancha.baseRate.toFixed(2)}`,
      currentScenario.multiplier.toFixed(4),
      `R$ ${currentScenario.ratePrancha.toFixed(2)}`,
      `+R$ ${currentScenario.diffPrancha.toFixed(2)}`,
    ],
    [
      config.tariffs.plataforma.name,
      `R$ ${config.tariffs.plataforma.baseRate.toFixed(2)}`,
      currentScenario.multiplier.toFixed(4),
      `R$ ${currentScenario.ratePlataforma.toFixed(2)}`,
      `+R$ ${currentScenario.diffPlataforma.toFixed(2)}`,
    ],
  ];

  const wsMemoria = XLSX.utils.aoa_to_sheet(memoriaData);
  XLSX.utils.book_append_sheet(wb, wsMemoria, 'Memória_de_Cálculo');

  // 2. Sheet: Sensibilidade_Diesel
  const sensibilidadeHeaders = [
    'Cenário',
    'Preço P1 (R$/L)',
    'Variação Bruta (ΔD)',
    'Ponderada c/ Adicionais',
    'Multiplicador',
    'Tarifa Prancha (R$/km)',
    'Tarifa Plataforma (R$/km)',
    'Status Gatilho',
  ];

  const sensibilidadeRows = sensitivityList.map((s) => [
    s.label,
    s.p1.toFixed(2),
    `${(s.deltaGross * 100).toFixed(2)}%`,
    `${(s.deltaApproved * 100).toFixed(2)}%`,
    s.multiplier.toFixed(4),
    s.ratePrancha.toFixed(2),
    s.ratePlataforma.toFixed(2),
    s.isTrigger ? 'DISPARADO' : 'EM ESPERA',
  ]);

  const wsSensibilidade = XLSX.utils.aoa_to_sheet([sensibilidadeHeaders, ...sensibilidadeRows]);
  XLSX.utils.book_append_sheet(wb, wsSensibilidade, 'Matriz_Sensibilidade');

  // 3. Sheet: Apuracao_Retroativa
  const retroData = [
    ['DEMONSTRATIVO DE APURAÇÃO DE RETROATIVO - NOTA COMPLEMENTAR'],
    ['Diferencial Prancha:', `+R$ ${currentScenario.diffPrancha.toFixed(2)} /km`],
    ['Diferencial Plataforma:', `+R$ ${currentScenario.diffPlataforma.toFixed(2)} /km`],
    [],
    ['Competência', 'KM Prancha', 'Retroativo Prancha (R$)', 'KM Plataforma', 'Retroativo Plataforma (R$)', 'Subtotal Mês (R$)'],
    ...retroEntries.map((e) => {
      const valPrancha = e.kmPrancha * currentScenario.diffPrancha;
      const valPlat = e.kmPlataforma * currentScenario.diffPlataforma;
      return [
        e.periodMonth,
        e.kmPrancha,
        valPrancha.toFixed(2),
        e.kmPlataforma,
        valPlat.toFixed(2),
        (valPrancha + valPlat).toFixed(2),
      ];
    }),
    [],
    [
      'TOTAL CONSOLIDADO',
      totalsRetro.totalKmPrancha,
      totalsRetro.retroPrancha.toFixed(2),
      totalsRetro.totalKmPlataforma,
      totalsRetro.retroPlataforma.toFixed(2),
      totalsRetro.totalRetro.toFixed(2),
    ],
  ];

  const wsRetro = XLSX.utils.aoa_to_sheet(retroData);
  XLSX.utils.book_append_sheet(wb, wsRetro, 'Apuração_Retroativo');

  // 4. Sheet: Historico_Planilhas_ANP
  if (anpHistory && anpHistory.length > 0) {
    const anpHeaders = [
      'Período',
      'Ano',
      'Mês',
      'Região ANP',
      'Sub-região / Praça',
      'Diesel S-10 Médio (R$/L)',
      'Preço Mínimo (R$/L)',
      'Preço Máximo (R$/L)',
      'Preço Base Contrato P0 (R$/L)',
      'Variação ΔD (%)',
      'Condição Gatilho (≥8%)',
      'Boletim / Planilha de Origem',
      'Notas e Homologações',
    ];

    const anpRows = anpHistory.map((item) => [
      item.period,
      item.year,
      item.month,
      item.region,
      item.subRegion,
      item.dieselS10Price.toFixed(2),
      item.minPrice.toFixed(2),
      item.maxPrice.toFixed(2),
      item.contractBaseP0.toFixed(2),
      `${item.deltaPercent.toFixed(2)}%`,
      item.triggerFired ? 'GATILHO DISPARADO (≥8%)' : 'DENTRO DO LIMIAR',
      item.sourceSheet,
      item.notes,
    ]);

    const wsAnp = XLSX.utils.aoa_to_sheet([anpHeaders, ...anpRows]);
    XLSX.utils.book_append_sheet(wb, wsAnp, 'Histórico_Planilhas_ANP');
  }

  // Generate binary and trigger download
  XLSX.writeFile(
    wb,
    `Memoria_Reajuste_Eldorado_Casagrande_ANP_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}
