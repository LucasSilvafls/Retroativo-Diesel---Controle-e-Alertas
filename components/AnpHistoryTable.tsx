'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Flame,
  Plus,
  ArrowRight,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle,
  X,
  Check,
  Calendar,
  Layers,
  Clock,
  Filter,
} from 'lucide-react';
import { AnpPriceRecord, ContractConfig, AnpScope } from '@/lib/types';
import { MONTH_NAMES_FULL, isAnpRecordInContractRange, formatDateBR, formatThresholdPct } from '@/lib/anpUtils';
import * as XLSX from 'xlsx';

export interface MonthlyAggregatedRecord extends AnpPriceRecord {
  weeksCount: number;
  triggerWeeksCount: number;
}

interface AnpHistoryTableProps {
  data: AnpPriceRecord[];
  onSelectRecord: (record: AnpPriceRecord) => void;
  onAddRecord: (record: AnpPriceRecord) => void;
  selectedRecordId?: string;
  currentBaseP0: number;
  contractConfig?: ContractConfig;
  anpScope?: AnpScope;
}

export function AnpHistoryTable({
  data,
  onSelectRecord,
  onAddRecord,
  selectedRecordId,
  currentBaseP0,
  contractConfig,
  anpScope,
}: AnpHistoryTableProps) {
  const [search, setSearch] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [onlyTriggers, setOnlyTriggers] = useState(false);
  const hasContractRange = Boolean(
    contractConfig && (contractConfig.startDate || contractConfig.endDate)
  );
  const [filterByContract, setFilterByContract] = useState(hasContractRange);
  const [viewGranularity, setViewGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Parâmetros dinâmicos do contrato ativo
  const effectiveBaseP0 = contractConfig?.baseP0 ?? currentBaseP0 ?? 5.96;
  const effectiveThreshold = contractConfig?.triggerThreshold ?? 0.08;
  const effectiveThresholdPct = effectiveThreshold * 100;
  const effectiveThresholdLabel = formatThresholdPct(effectiveThresholdPct);

  // New Record Form State
  const [newPeriod, setNewPeriod] = useState('Dez/2025');
  const [newPrice, setNewPrice] = useState('7.35');
  const [newMinPrice, setNewMinPrice] = useState('7.10');
  const [newMaxPrice, setNewMaxPrice] = useState('7.60');
  const [newBaseP0, setNewBaseP0] = useState(effectiveBaseP0.toFixed(2));
  const [newNotes, setNewNotes] = useState('Nova coleta da planilha semanal da ANP.');
  const [newSheetSource, setNewSheetSource] = useState('Boletim ANP MS Dez/2025');

  // Sincroniza e reseta filtros sempre que o cliente ou fase for alterado
  const contractKey = contractConfig
    ? `${contractConfig.id || contractConfig.contractNumber || contractConfig.client}-${contractConfig.startDate || ''}-${contractConfig.endDate || ''}`
    : '';

  useEffect(() => {
    // Ativa automaticamente o recorte da vigência contratual (data de início e fim)
    setFilterByContract(hasContractRange);
    setSelectedYear('all');
    setSearch('');
  }, [contractKey, hasContractRange]);

  // Dynamic available years
  const availableYears = useMemo(() => {
    const setYears = new Set(data.map((d) => d.year.toString()));
    return Array.from(setYears).sort((a, b) => b.localeCompare(a));
  }, [data]);

  // Selected reference record from raw weekly data (used to match monthly selection highlighting)
  const selectedWeeklyRecord = useMemo(() => {
    if (!selectedRecordId) return null;
    const cleanSel = selectedRecordId.replace('anp-tl-', 'anp-');
    return data.find((r) => r.id === selectedRecordId || r.id.replace('anp-tl-', 'anp-') === cleanSel) || null;
  }, [data, selectedRecordId]);

  // 1. Dataset normalizado com parâmetros contratuais ativos (P0 e Limiar de Gatilho)
  const normalizedData = useMemo(() => {
    return data.map((d) => {
      const delta = ((d.dieselS10Price - effectiveBaseP0) / effectiveBaseP0) * 100;
      const isTrigger = (d.dieselS10Price - effectiveBaseP0) / effectiveBaseP0 >= effectiveThreshold;
      return {
        ...d,
        contractBaseP0: effectiveBaseP0,
        deltaPercent: Number(delta.toFixed(2)),
        triggerFired: isTrigger,
      };
    });
  }, [data, effectiveBaseP0, effectiveThreshold]);

  // 2. Dataset delimitado pela vigência/fase do contrato quando o filtro estiver ativo
  const scopedData = useMemo(() => {
    if (
      filterByContract &&
      contractConfig &&
      (contractConfig.startDate || contractConfig.endDate)
    ) {
      return normalizedData.filter((d) =>
        isAnpRecordInContractRange(d, contractConfig.startDate, contractConfig.endDate)
      );
    }
    return normalizedData;
  }, [normalizedData, filterByContract, contractConfig]);

  // 3. Agregação Mensal Consolidada (delimitada pelo período ativo do contrato)
  const monthlyRecords = useMemo<MonthlyAggregatedRecord[]>(() => {
    const map = new Map<string, AnpPriceRecord[]>();
    scopedData.forEach((rec) => {
      const key = `${rec.year}-${String(rec.month).padStart(2, '0')}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(rec);
    });

    const list: MonthlyAggregatedRecord[] = [];
    map.forEach((records, key) => {
      const [yearStr, monthStr] = key.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      const count = records.length;
      const avgPrice = records.reduce((acc, r) => acc + r.dieselS10Price, 0) / count;
      const avgBaseP0 = effectiveBaseP0;
      const minP = Math.min(...records.map((r) => r.minPrice));
      const maxP = Math.max(...records.map((r) => r.maxPrice));
      const delta = ((avgPrice - avgBaseP0) / avgBaseP0) * 100;
      const isTrigger = delta >= effectiveThresholdPct;
      const triggerWeeksCount = records.filter((r) => r.triggerFired).length;
      const monthName = MONTH_NAMES_FULL[month - 1] || `Mês ${month}`;

      list.push({
        id: `anp-month-${year}-${String(month).padStart(2, '0')}`,
        period: `${monthName}/${year}`,
        year,
        month,
        region: 'Mato Grosso do Sul (MS)',
        subRegion: 'Consolidado Oficial ANP MS',
        dieselS10Price: Number(avgPrice.toFixed(2)),
        minPrice: Number(minP.toFixed(2)),
        maxPrice: Number(maxP.toFixed(2)),
        contractBaseP0: Number(avgBaseP0.toFixed(2)),
        deltaPercent: Number(delta.toFixed(2)),
        triggerFired: isTrigger,
        notes: `Média consolidada oficial da ANP para ${monthName}/${year} apurada sobre ${count} semanas (${triggerWeeksCount} com gatilho disparado).`,
        sourceSheet: `Consolidado Mensal ANP (${count} ${count === 1 ? 'semana' : 'semanas'})`,
        weeksCount: count,
        triggerWeeksCount,
      });
    });

    // Ordenação decrescente: mês mais recente no topo (igual ao padrão da tabela de semanas)
    list.sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return b.month - a.month;
    });

    return list;
  }, [scopedData, effectiveBaseP0, effectiveThresholdPct]);

  // 4. Active dataset according to selected granularity (weekly or monthly)
  const activeDataset = useMemo(() => {
    return viewGranularity === 'weekly' ? scopedData : monthlyRecords;
  }, [viewGranularity, scopedData, monthlyRecords]);

  // 5. Filtered dataset
  const filteredRecords = useMemo(() => {
    return activeDataset.filter((item) => {
      // Year filter
      if (selectedYear !== 'all' && item.year.toString() !== selectedYear) {
        return false;
      }
      // Trigger filter
      if (onlyTriggers && !item.triggerFired) {
        return false;
      }
      // Search text
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchesPeriod = item.period.toLowerCase().includes(query);
        const matchesNotes = item.notes.toLowerCase().includes(query);
        const matchesSheet = item.sourceSheet.toLowerCase().includes(query);
        return matchesPeriod || matchesNotes || matchesSheet;
      }
      return true;
    });
  }, [activeDataset, selectedYear, onlyTriggers, search]);

  // Export ANP Table to standalone Excel (supports both Weekly and Monthly mode)
  const handleExportAnpExcel = () => {
    const wb = XLSX.utils.book_new();
    const isMonthly = viewGranularity === 'monthly';
    const exportList = filteredRecords;

    const rows = [
      [
        isMonthly
          ? `HISTÓRICO MENSAL CONSOLIDADO DE PREÇOS ANP DIESEL S-10 - ${contractConfig?.client ? contractConfig.client.toUpperCase() : 'CASAGRANDE'}`
          : `HISTÓRICO DE PREÇOS ANP DIESEL S-10 - ${contractConfig?.client ? contractConfig.client.toUpperCase() : 'CASAGRANDE'}`,
      ],
      ['Praça / Região:', 'Mato Grosso do Sul (MS) / Três Lagoas'],
      ['Contrato / Fase:', contractConfig?.phaseName || contractConfig?.contractNumber || 'Vigente'],
      ['Data da Exportação:', new Date().toLocaleDateString('pt-BR')],
      ['Modo de Visualização:', isMonthly ? 'Consolidado Mensal' : 'Semanas Oficiais'],
      [],
      isMonthly
        ? [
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
          ]
        : [
            'Período',
            'Ano',
            'Mês',
            'Diesel S-10 Médio (R$/L)',
            'Mínimo (R$/L)',
            'Máximo (R$/L)',
            'Preço Base Contrato P0 (R$/L)',
            'Variação ΔD (%)',
            'Status do Gatilho',
            'Planilha / Boletim Fonte',
            'Notas e Homologações',
          ],
      ...exportList.map((d) => {
        const item = d as MonthlyAggregatedRecord;
        if (isMonthly) {
          return [
            item.period,
            item.year,
            item.month,
            item.weeksCount ?? 1,
            item.dieselS10Price,
            item.minPrice,
            item.maxPrice,
            item.contractBaseP0,
            item.deltaPercent / 100,
            item.triggerFired ? `GATILHO DISPARADO (≥${effectiveThresholdLabel}%)` : 'DENTRO DO LIMIAR',
            item.sourceSheet,
            item.notes,
          ];
        }
        return [
          d.period,
          d.year,
          d.month,
          d.dieselS10Price,
          d.minPrice,
          d.maxPrice,
          d.contractBaseP0,
          d.deltaPercent / 100,
          d.triggerFired ? `GATILHO DISPARADO (≥${effectiveThresholdLabel}%)` : 'DENTRO DO LIMIAR',
          d.sourceSheet,
          d.notes,
        ];
      }),
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);

    // Formatação numérica explícita (sem converter números em strings)
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    for (let R = 7; R <= range.e.r; ++R) {
      const priceCols = isMonthly ? [4, 5, 6, 7] : [3, 4, 5, 6];
      for (const c of priceCols) {
        const cell = ws[XLSX.utils.encode_cell({ r: R, c })];
        if (cell && typeof cell.v === 'number') {
          cell.t = 'n';
          cell.z = '"R$ "#,##0.00';
        }
      }
      const deltaCol = isMonthly ? 8 : 7;
      const cellDelta = ws[XLSX.utils.encode_cell({ r: R, c: deltaCol })];
      if (cellDelta && typeof cellDelta.v === 'number') {
        cellDelta.t = 'n';
        cellDelta.z = '0.00%';
      }
    }

    XLSX.utils.book_append_sheet(wb, ws, isMonthly ? 'Precos_ANP_Mensal' : 'Preços_ANP_Diesel');
    const prefix = isMonthly ? 'Planilha_Historico_ANP_Mensal_Diesel_S10' : 'Planilha_Historico_ANP_Diesel_S10';
    XLSX.writeFile(wb, `${prefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleSaveNewRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = parseFloat(newPrice);
    const baseP0Num = parseFloat(newBaseP0) || currentBaseP0;
    const delta = baseP0Num > 0 ? ((priceNum - baseP0Num) / baseP0Num) * 100 : 0;
    const isTrigger = delta >= effectiveThresholdPct;

    const record: AnpPriceRecord = {
      id: `anp-${Date.now()}`,
      period: newPeriod.trim(),
      year: parseInt(newPeriod.split('/')[1]) || new Date().getFullYear(),
      month: 12,
      region: 'Mato Grosso do Sul (MS)',
      subRegion: 'Três Lagoas / Leste MS',
      dieselS10Price: priceNum,
      minPrice: parseFloat(newMinPrice) || priceNum * 0.97,
      maxPrice: parseFloat(newMaxPrice) || priceNum * 1.04,
      contractBaseP0: baseP0Num,
      deltaPercent: Number(delta.toFixed(2)),
      triggerFired: isTrigger,
      notes: newNotes,
      sourceSheet: newSheetSource,
    };

    onAddRecord(record);
    setIsAddModalOpen(false);
  };

  return (
    <section className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 shadow-sm space-y-4 transition-colors">
      {/* Header and Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Tabela Analítica das Planilhas de Preços da ANP
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Registro estruturado de todas as semanas e meses apurados da ANP com status de gatilho
            e notas de auditoria.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Seletor de Granularidade: Modo Semanas vs Modo Meses */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1c2432] rounded-lg border border-slate-200 dark:border-[#283548]">
            <button
              type="button"
              onClick={() => setViewGranularity('weekly')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewGranularity === 'weekly'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Visualizar por semanas oficiais individuais da ANP"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Semanas</span>
            </button>
            <button
              type="button"
              onClick={() => setViewGranularity('monthly')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewGranularity === 'monthly'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Visualizar consolidados mensais com média de preços e gatilhos"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Meses</span>
            </button>
          </div>

          <button
            onClick={handleExportAnpExcel}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2432] hover:bg-slate-200 dark:hover:bg-[#283548] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            title={viewGranularity === 'monthly' ? 'Exportar histórico consolidado mensal em Excel' : 'Exportar histórico semanal em Excel'}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Exportar Planilha ANP</span>
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Inserir Preço ANP</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={
              viewGranularity === 'monthly'
                ? 'Buscar por mês consolidado (ex: Outubro, Out/2026, 2026)...'
                : 'Buscar por mês, boletim ou parecer (ex: Out/2026, safra, gatilho)...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-hidden"
          />
        </div>

        {/* Year, Trigger Filters & Counter */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400 text-[11px]">Ano:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-white focus:border-emerald-500 focus:outline-hidden cursor-pointer"
            >
              <option value="all">Todos os Anos</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Ano {yr}
                </option>
              ))}
            </select>
          </div>

          {contractConfig && (contractConfig.startDate || contractConfig.endDate) && (
            <button
              type="button"
              onClick={() => setFilterByContract((prev) => !prev)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
                filterByContract
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs ring-1 ring-emerald-400/50'
                  : 'bg-slate-100 dark:bg-[#1c2432] text-slate-600 dark:text-slate-400 border-slate-300 dark:border-[#283548] hover:bg-slate-200'
              }`}
              title="Alternar entre o período exclusivo de vigência deste contrato e o ano completo"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {filterByContract
                  ? `Apenas Vigência (${contractConfig.phaseName || 'Fase Ativa'})`
                  : 'Exibir Ano Completo (Todos os Meses de 2026)'}
              </span>
            </button>
          )}

          <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyTriggers}
              onChange={(e) => setOnlyTriggers(e.target.checked)}
              className="rounded accent-red-500 w-3.5 h-3.5 cursor-pointer"
            />
            <span className="flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
              <Flame className="w-3.5 h-3.5" />
              Apenas Gatilhos Disparados (≥ {effectiveThresholdLabel}%)
            </span>
          </label>

          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1c2432] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-[#283548]">
            {filteredRecords.length} {viewGranularity === 'weekly' ? 'semanas' : 'meses'}
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#283548]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-[#283548] bg-slate-100 dark:bg-[#1c2432] text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3">
                {viewGranularity === 'monthly' ? 'Mês / Competência' : 'Período / Semana'}
              </th>
              <th className="py-2.5 px-3">Preço Médio ANP</th>
              <th className="py-2.5 px-3">Faixa Mín / Máx</th>
              <th className="py-2.5 px-3">Base Contrato (P0)</th>
              <th className="py-2.5 px-3">Variação Bruta (ΔD)</th>
              <th className="py-2.5 px-3 text-center">Status do Gatilho</th>
              <th className="py-2.5 px-3">Origem / Boletim</th>
              <th className="py-2.5 px-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#283548] text-xs font-mono-tabular">
            {filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500 text-xs">
                  Nenhum registro encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              filteredRecords.map((item) => {
                const monthlyItem = item as MonthlyAggregatedRecord;
                const cleanSel = (selectedRecordId || '').replace('anp-tl-', 'anp-');
                const isSelected =
                  selectedRecordId === item.id ||
                  item.id.replace('anp-tl-', 'anp-') === cleanSel ||
                  (viewGranularity === 'monthly' &&
                    selectedWeeklyRecord &&
                    selectedWeeklyRecord.year === item.year &&
                    selectedWeeklyRecord.month === item.month);
                return (
                  <tr
                    key={item.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/10 font-bold border-l-4 border-emerald-500'
                        : item.triggerFired
                        ? 'hover:bg-red-500/5 dark:hover:bg-[#1c2432]/60'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1c2432]/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-sans font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {item.triggerFired && (
                        <Flame className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      )}
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{item.period}</span>
                          {!filterByContract && contractConfig && (contractConfig.startDate || contractConfig.endDate) && isAnpRecordInContractRange(item, contractConfig.startDate, contractConfig.endDate) && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              Vigência Ativa
                            </span>
                          )}
                        </div>
                        {viewGranularity === 'monthly' && (
                          <span className="block text-[10px] text-slate-400 dark:text-slate-500 font-normal font-sans">
                            {monthlyItem.weeksCount} {monthlyItem.weeksCount === 1 ? 'semana apurada' : 'semanas apuradas'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-bold">
                      R$ {item.dieselS10Price.toFixed(2)} /L
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 text-[11px]">
                      R$ {item.minPrice.toFixed(2)} - R$ {item.maxPrice.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                      R$ {item.contractBaseP0.toFixed(2)} /L
                    </td>
                    <td
                      className={`py-2.5 px-3 font-bold ${
                        item.triggerFired
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {item.deltaPercent >= 0 ? '+' : ''}
                      {item.deltaPercent.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {item.triggerFired ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30">
                          <AlertTriangle className="w-3 h-3" />
                          DISPARADO (≥ {effectiveThresholdLabel}%)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                          <CheckCircle className="w-3 h-3 text-slate-500" />
                          Limiar OK (&lt; {effectiveThresholdLabel}%)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-500 dark:text-slate-400 text-[11px]">
                      <span className="block truncate max-w-[200px]" title={item.notes}>
                        {item.sourceSheet}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={() => onSelectRecord(item)}
                        className="px-2.5 py-1 rounded bg-slate-100 dark:bg-[#1c2432] hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-600 text-slate-700 dark:text-slate-300 text-[11px] font-medium transition-all inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                        title={
                          viewGranularity === 'monthly'
                            ? `Carregar média mensal de ${item.period} na Memória de Cálculo`
                            : 'Carregar preço desta semana na Memória de Cálculo e Simulador'
                        }
                      >
                        <span>Simular</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal for adding manual ANP price */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNewRecord}
            className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#283548]">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-500" />
                Inserir Nova Coleta de Preço da ANP
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Mês / Período (Ex: Dez/2025)
                </label>
                <input
                  type="text"
                  required
                  value={newPeriod}
                  onChange={(e) => setNewPeriod(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Preço Médio Diesel S-10 (R$/L)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Preço Mínimo Coletado (R$/L)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newMinPrice}
                  onChange={(e) => setNewMinPrice(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Preço Máximo Coletado (R$/L)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newMaxPrice}
                  onChange={(e) => setNewMaxPrice(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Preço Base P0 Vigente (R$/L)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={newBaseP0}
                  onChange={(e) => setNewBaseP0(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Identificação do Boletim ANP
                </label>
                <input
                  type="text"
                  value={newSheetSource}
                  onChange={(e) => setNewSheetSource(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white font-mono text-xs focus:border-emerald-500 focus:outline-hidden"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-400 text-xs mb-1">
                Observações de Auditoria
              </label>
              <textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#1c2432] border border-slate-300 dark:border-[#283548] rounded-lg p-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
              ></textarea>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-[#283548]">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-[#1c2432] text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 glow-green"
              >
                <Check className="w-4 h-4" />
                <span>Salvar Registro</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
