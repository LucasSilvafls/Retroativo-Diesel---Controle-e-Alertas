'use client';

import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  AlertTriangle,
  Flame,
  CheckCircle,
  BarChart3,
  LineChart,
  Info,
} from 'lucide-react';
import { AnpPriceRecord } from '@/lib/types';

interface AnpChartProps {
  data: AnpPriceRecord[];
  onSelectRecord: (record: AnpPriceRecord) => void;
  selectedRecordId?: string;
}

export function AnpChart({ data, onSelectRecord, selectedRecordId }: AnpChartProps) {
  const [viewMode, setViewMode] = useState<'variation' | 'price'>('variation');
  const [filterPeriod, setFilterPeriod] = useState<'all' | '2025' | '2024' | 'triggers'>('all');
  const [hoveredRecord, setHoveredRecord] = useState<AnpPriceRecord | null>(null);

  // Filtered dataset
  const filteredData = useMemo(() => {
    switch (filterPeriod) {
      case '2025':
        return data.filter((d) => d.year === 2025);
      case '2024':
        return data.filter((d) => d.year === 2024);
      case 'triggers':
        return data.filter((d) => d.triggerFired);
      default:
        return data;
    }
  }, [data, filterPeriod]);

  // Statistics
  const stats = useMemo(() => {
    const totalCount = filteredData.length;
    const triggerCount = filteredData.filter((d) => d.triggerFired).length;
    const triggerPct = totalCount > 0 ? (triggerCount / totalCount) * 100 : 0;
    const maxDelta = Math.max(...filteredData.map((d) => d.deltaPercent), 0);
    const maxDeltaRecord = filteredData.find((d) => d.deltaPercent === maxDelta);
    const avgPrice =
      totalCount > 0
        ? filteredData.reduce((acc, d) => acc + d.dieselS10Price, 0) / totalCount
        : 0;

    return {
      totalCount,
      triggerCount,
      triggerPct,
      maxDelta,
      maxDeltaRecord,
      avgPrice,
    };
  }, [filteredData]);

  // SVG Chart Dimensions
  const svgWidth = 1000;
  const svgHeight = 360;
  const padding = { top: 40, right: 30, bottom: 60, left: 60 };
  const chartWidth = svgWidth - padding.left - padding.right;
  const chartHeight = svgHeight - padding.top - padding.bottom;

  // Chart calculations for Variation Mode
  const maxVarVal = useMemo(() => {
    const highest = Math.max(...filteredData.map((d) => d.deltaPercent), 10);
    return Math.ceil(highest / 5) * 5; // round up to multiple of 5 (e.g. 25%)
  }, [filteredData]);

  const minVarVal = 0; // Baseline zero variation

  // Chart calculations for Price Mode
  const { minPriceVal, maxPriceVal } = useMemo(() => {
    if (filteredData.length === 0) return { minPriceVal: 5, maxPriceVal: 8 };
    const allPrices = filteredData.flatMap((d) => [d.dieselS10Price, d.contractBaseP0]);
    const minP = Math.floor(Math.min(...allPrices) * 10) / 10 - 0.2;
    const maxP = Math.ceil(Math.max(...allPrices) * 10) / 10 + 0.2;
    return { minPriceVal: Math.max(4.5, minP), maxPriceVal: maxP };
  }, [filteredData]);

  // Coordinates helper
  const getX = (index: number) => {
    if (filteredData.length <= 1) return padding.left + chartWidth / 2;
    return padding.left + (index / (filteredData.length - 1)) * chartWidth;
  };

  const getVarY = (val: number) => {
    const normalized = (val - minVarVal) / (maxVarVal - minVarVal);
    return padding.top + chartHeight - normalized * chartHeight;
  };

  const getPriceY = (val: number) => {
    const normalized = (val - minPriceVal) / (maxPriceVal - minPriceVal);
    return padding.top + chartHeight - normalized * chartHeight;
  };

  const triggerThresholdY = getVarY(8.0);

  // Generate SVG path for variation line
  const variationPoints = filteredData.map((d, i) => `${getX(i)},${getVarY(d.deltaPercent)}`);
  const variationLinePath =
    filteredData.length > 0 ? `M ${variationPoints.join(' L ')}` : '';

  // Area under variation
  const variationAreaPath =
    filteredData.length > 0
      ? `M ${getX(0)},${getVarY(0)} L ${variationPoints.join(' L ')} L ${getX(
          filteredData.length - 1
        )},${getVarY(0)} Z`
      : '';

  // Price line paths
  const anpPricePoints = filteredData.map((d, i) => `${getX(i)},${getPriceY(d.dieselS10Price)}`);
  const basePricePoints = filteredData.map((d, i) => `${getX(i)},${getPriceY(d.contractBaseP0)}`);
  const anpPricePath = filteredData.length > 0 ? `M ${anpPricePoints.join(' L ')}` : '';
  const basePricePath = filteredData.length > 0 ? `M ${basePricePoints.join(' L ')}` : '';

  return (
    <div className="bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 shadow-sm space-y-5 transition-colors">
      {/* Header and Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              <TrendingUp className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Gráfico Evolutivo: Histórico ANP & Meses com Gatilho
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Análise temporal da curva do Diesel S-10 contra o limiar contratual de{' '}
            <strong className="text-red-600 dark:text-red-400 font-mono">8,00%</strong>. Clique em
            qualquer mês para simular aquele ponto.
          </p>
        </div>

        {/* View Mode & Filter Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Mode switch */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1c2432] rounded-lg border border-slate-200 dark:border-[#283548]">
            <button
              onClick={() => setViewMode('variation')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
                viewMode === 'variation'
                  ? 'bg-white dark:bg-[#131923] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>% Variação (ΔD) vs Gatilho</span>
            </button>
            <button
              onClick={() => setViewMode('price')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
                viewMode === 'price'
                  ? 'bg-white dark:bg-[#131923] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LineChart className="w-3.5 h-3.5" />
              <span>Preço ANP (R$/L) vs Base P0</span>
            </button>
          </div>

          {/* Period Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1c2432] rounded-lg border border-slate-200 dark:border-[#283548] overflow-x-auto max-w-full no-scrollbar">
            <button
              onClick={() => setFilterPeriod('all')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                filterPeriod === 'all'
                  ? 'bg-white dark:bg-[#131923] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Todos (2024-2025)
            </button>
            <button
              onClick={() => setFilterPeriod('2025')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                filterPeriod === '2025'
                  ? 'bg-white dark:bg-[#131923] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Ano 2025
            </button>
            <button
              onClick={() => setFilterPeriod('2024')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                filterPeriod === '2024'
                  ? 'bg-white dark:bg-[#131923] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Ano 2024
            </button>
            <button
              onClick={() => setFilterPeriod('triggers')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                filterPeriod === 'triggers'
                  ? 'bg-red-500 text-white shadow-xs'
                  : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
              }`}
            >
              <Flame className="w-3 h-3" />
              <span>Gatilhos Disparados</span>
            </button>
          </div>
        </div>
      </div>

      {/* Summary Stat Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 block">
            Meses no Filtro
          </span>
          <span className="text-lg font-mono-tabular font-bold text-slate-900 dark:text-white">
            {stats.totalCount} meses
          </span>
          <span className="text-[11px] text-slate-500 block">
            Série histórica Três Lagoas / MS
          </span>
        </div>

        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30">
          <span className="text-[10px] font-mono uppercase text-red-600 dark:text-red-400 font-bold block flex items-center gap-1">
            <Flame className="w-3 h-3" />
            Meses com Gatilho (≥ 8%)
          </span>
          <span className="text-lg font-mono-tabular font-extrabold text-red-600 dark:text-red-400">
            {stats.triggerCount} meses{' '}
            <span className="text-xs font-normal">({stats.triggerPct.toFixed(1)}%)</span>
          </span>
          <span className="text-[11px] text-red-700/80 dark:text-red-400/80 block">
            Disparos contratuais registrados
          </span>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 block">
            Pico de Variação (ΔD)
          </span>
          <span className="text-lg font-mono-tabular font-bold text-red-600 dark:text-red-400">
            +{stats.maxDelta.toFixed(2)}%
          </span>
          <span className="text-[11px] text-slate-500 block">
            {stats.maxDeltaRecord?.period || '-'} (R${' '}
            {stats.maxDeltaRecord?.dieselS10Price.toFixed(2)}/L)
          </span>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 block">
            Preço Médio no Período
          </span>
          <span className="text-lg font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400">
            R$ {stats.avgPrice.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">/L</span>
          </span>
          <span className="text-[11px] text-slate-500 block">
            Média ponderada do período
          </span>
        </div>
      </div>

      {/* Legenda do Gráfico (Rótulos e Identificação do Gatilho) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548] text-xs gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold uppercase tracking-wider">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          <span>Legenda do Gráfico:</span>
        </div>

        {viewMode === 'variation' ? (
          <div className="flex items-center gap-4 flex-wrap text-xs">
            {/* Linha Tracejada Vermelha: Limiar de Gatilho (+8,00%) */}
            <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/25 px-2.5 py-1 rounded-md">
              <span className="w-6 border-t-2 border-dashed border-red-500 inline-block"></span>
              <span className="font-mono font-bold text-red-600 dark:text-red-400 text-[11px]">
                Linha Pontilhada Vermelha: Limiar de Gatilho (+8,00%)
              </span>
            </div>

            {/* Barra Vermelha (!): Gatilho Disparado */}
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-red-500 inline-block"></span>
              <span className="text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                Mês com Gatilho Disparado (ΔD ≥ 8,00%)
              </span>
            </div>

            {/* Barra Verde: Limiar em Conformidade */}
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block"></span>
              <span className="text-slate-700 dark:text-slate-300 text-[11px]">
                Dentro do Limiar (&lt; 8,00%)
              </span>
            </div>

            {/* Curva de Tendência */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-emerald-500 inline-block"></span>
              <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                Curva de Variação
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 flex-wrap text-xs">
            {/* Preço Médio ANP */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-emerald-500 inline-block"></span>
              <span className="text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                Preço Médio ANP Diesel S-10 (R$/L)
              </span>
            </div>

            {/* Preço Base Contratual P0 */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 border-t-2 border-dashed border-slate-500 inline-block"></span>
              <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                Preço Base Vigente no Contrato (P0)
              </span>
            </div>

            {/* Ponto Vermelho de Gatilho */}
            <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/25 px-2 py-0.5 rounded">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span>
              <span className="text-red-600 dark:text-red-400 font-bold text-[11px] font-mono">
                Ponto de Gatilho Disparado
              </span>
            </div>
          </div>
        )}
      </div>

      {/* SVG Interactive Chart */}
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto min-w-[750px] font-mono select-none"
        >
          <defs>
            {/* Gradients */}
            <linearGradient id="varGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.35" />
              <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
            </linearGradient>

            <linearGradient id="barTriggerGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" />
              <stop offset="100%" stopColor="#b91c1c" />
            </linearGradient>

            <linearGradient id="barNormalGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {viewMode === 'variation' ? (
            <>
              {[0, 5, 8, 10, 15, 20, 25].map((val) => {
                if (val > maxVarVal) return null;
                const y = getVarY(val);
                const isThreshold = val === 8;
                return (
                  <g key={val}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={svgWidth - padding.right}
                      y2={y}
                      stroke={
                        isThreshold
                          ? '#ef4444'
                          : 'currentColor'
                      }
                      strokeDasharray={isThreshold ? '5,5' : '2,4'}
                      strokeWidth={isThreshold ? '2' : '1'}
                      className={
                        isThreshold
                          ? 'opacity-80'
                          : 'text-slate-200 dark:text-slate-800'
                      }
                    />
                    <text
                      x={padding.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      className={`text-[11px] ${
                        isThreshold
                          ? 'fill-red-500 font-bold'
                          : 'fill-slate-400 dark:fill-slate-500'
                      }`}
                    >
                      {val}%
                    </text>
                  </g>
                );
              })}
            </>
          ) : (
            /* Grid lines for Price view */
            <>
              {[5.0, 5.5, 6.0, 6.5, 7.0, 7.5].map((val) => {
                if (val < minPriceVal || val > maxPriceVal) return null;
                const y = getPriceY(val);
                return (
                  <g key={val}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={svgWidth - padding.right}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray="2,4"
                      strokeWidth="1"
                      className="text-slate-200 dark:text-slate-800"
                    />
                    <text
                      x={padding.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="text-[11px] fill-slate-400 dark:fill-slate-500"
                    >
                      R$ {val.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {/* Mode 1: Variation Mode (Bars + Trend line + Trigger Pills) */}
          {viewMode === 'variation' && (
            <>
              {/* Background Area fill */}
              <path d={variationAreaPath} fill="url(#varGrad)" />

              {/* Trend Line */}
              <path
                d={variationLinePath}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                className="opacity-60"
              />

              {/* Bars and Markers */}
              {filteredData.map((d, i) => {
                const x = getX(i);
                const barWidth = Math.max(
                  8,
                  Math.min(26, (chartWidth / filteredData.length) * 0.6)
                );
                const barHeight = chartHeight - (getVarY(d.deltaPercent) - padding.top);
                const y = getVarY(d.deltaPercent);
                const isSelected = selectedRecordId === d.id;
                const isHovered = hoveredRecord?.id === d.id;

                return (
                  <g
                    key={d.id}
                    className="cursor-pointer transition-transform group"
                    onClick={() => onSelectRecord(d)}
                    onMouseEnter={() => setHoveredRecord(d)}
                    onMouseLeave={() => setHoveredRecord(null)}
                  >
                    {/* Vertical guideline */}
                    <line
                      x1={x}
                      y1={padding.top}
                      x2={x}
                      y2={padding.top + chartHeight}
                      stroke="currentColor"
                      strokeWidth="1"
                      className="text-slate-200 dark:text-slate-800/80 opacity-0 group-hover:opacity-100 transition-opacity"
                    />

                    {/* Bar */}
                    <rect
                      x={x - barWidth / 2}
                      y={y}
                      width={barWidth}
                      height={Math.max(2, barHeight)}
                      rx="3"
                      fill={
                        d.triggerFired
                          ? 'url(#barTriggerGrad)'
                          : 'url(#barNormalGrad)'
                      }
                      className={`transition-opacity ${
                        isHovered || isSelected ? 'opacity-100' : 'opacity-85'
                      } ${d.triggerFired ? 'glow-red' : ''}`}
                    />

                    {/* Point on top */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected || isHovered ? 6 : 4}
                      fill={d.triggerFired ? '#ef4444' : '#10b981'}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />

                    {/* Trigger Flame/Badge on top of bar */}
                    {d.triggerFired && (
                      <g transform={`translate(${x}, ${y - 12})`}>
                        <circle
                          cx="0"
                          cy="0"
                          r="7"
                          className="fill-red-500/20 stroke-red-500 animate-pulse"
                        />
                        <text
                          x="0"
                          y="3"
                          textAnchor="middle"
                          className="text-[9px] font-bold fill-red-500"
                        >
                          !
                        </text>
                      </g>
                    )}

                    {/* Percentage Value on top */}
                    <text
                      x={x}
                      y={d.triggerFired ? y - 22 : y - 8}
                      textAnchor="middle"
                      className={`text-[10px] font-bold font-mono-tabular ${
                        d.triggerFired
                          ? 'fill-red-600 dark:fill-red-400 font-extrabold'
                          : 'fill-slate-600 dark:fill-slate-400'
                      }`}
                    >
                      +{d.deltaPercent.toFixed(1)}%
                    </text>

                    {/* X-axis Month Label */}
                    <text
                      x={x}
                      y={padding.top + chartHeight + 20}
                      textAnchor="middle"
                      className={`text-[10px] font-mono ${
                        isSelected
                          ? 'fill-emerald-500 font-bold'
                          : d.triggerFired
                          ? 'fill-red-500 font-bold'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      {d.period.split('/')[0]}
                    </text>
                    <text
                      x={x}
                      y={padding.top + chartHeight + 34}
                      textAnchor="middle"
                      className="text-[9px] font-mono fill-slate-400 dark:fill-slate-600"
                    >
                      {d.period.split('/')[1] ? `'${d.period.split('/')[1].slice(2)}` : ''}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {/* Mode 2: Price Mode (Diesel S-10 vs Base P0 curves) */}
          {viewMode === 'price' && (
            <>
              {/* Base Price Line (P0) */}
              <path
                d={basePricePath}
                fill="none"
                stroke="#64748b"
                strokeWidth="2"
                strokeDasharray="4,4"
              />

              {/* ANP Price Line */}
              <path
                d={anpPricePath}
                fill="none"
                stroke="#10b981"
                strokeWidth="3"
                className="glow-green"
              />

              {/* Data points */}
              {filteredData.map((d, i) => {
                const x = getX(i);
                const yAnp = getPriceY(d.dieselS10Price);
                const yBase = getPriceY(d.contractBaseP0);
                const isSelected = selectedRecordId === d.id;
                const isHovered = hoveredRecord?.id === d.id;

                return (
                  <g
                    key={d.id}
                    className="cursor-pointer group"
                    onClick={() => onSelectRecord(d)}
                    onMouseEnter={() => setHoveredRecord(d)}
                    onMouseLeave={() => setHoveredRecord(null)}
                  >
                    {/* Vertical connect line between Base and ANP */}
                    <line
                      x1={x}
                      y1={yBase}
                      x2={x}
                      y2={yAnp}
                      stroke={d.triggerFired ? '#ef4444' : '#10b981'}
                      strokeWidth={d.triggerFired ? '2' : '1'}
                      strokeDasharray="2,2"
                      className="opacity-70"
                    />

                    {/* Point on Base P0 */}
                    <circle cx={x} cy={yBase} r="3" fill="#64748b" />

                    {/* Point on ANP S-10 */}
                    <circle
                      cx={x}
                      cy={yAnp}
                      r={isSelected || isHovered ? 6 : 4}
                      fill={d.triggerFired ? '#ef4444' : '#10b981'}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />

                    {/* Price Value */}
                    <text
                      x={x}
                      y={yAnp - 10}
                      textAnchor="middle"
                      className={`text-[10px] font-bold ${
                        d.triggerFired
                          ? 'fill-red-600 dark:fill-red-400 font-extrabold'
                          : 'fill-emerald-600 dark:fill-emerald-400'
                      }`}
                    >
                      R$ {d.dieselS10Price.toFixed(2)}
                    </text>

                    {/* X-axis Label */}
                    <text
                      x={x}
                      y={padding.top + chartHeight + 20}
                      textAnchor="middle"
                      className={`text-[10px] font-mono ${
                        d.triggerFired
                          ? 'fill-red-500 font-bold'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      {d.period.split('/')[0]}
                    </text>
                    <text
                      x={x}
                      y={padding.top + chartHeight + 34}
                      textAnchor="middle"
                      className="text-[9px] font-mono fill-slate-400 dark:fill-slate-600"
                    >
                      {d.period.split('/')[1] ? `'${d.period.split('/')[1].slice(2)}` : ''}
                    </text>
                  </g>
                );
              })}

            </>
          )}
        </svg>

        {/* Hover / Selected Detail Card */}
        {hoveredRecord && (
          <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#1c2432] border border-slate-200 dark:border-[#283548] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-lg border ${
                  hoveredRecord.triggerFired
                    ? 'bg-red-500/10 border-red-500/30 text-red-500'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                }`}
              >
                {hoveredRecord.triggerFired ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white font-sans text-sm">
                    {hoveredRecord.period} ({hoveredRecord.subRegion})
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                      hoveredRecord.triggerFired
                        ? 'bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/40'
                        : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
                    }`}
                  >
                    {hoveredRecord.triggerFired
                      ? 'GATILHO DISPARADO (≥ 8%)'
                      : 'DENTRO DO LIMIAR'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  Diesel ANP: <strong>R$ {hoveredRecord.dieselS10Price.toFixed(2)}/L</strong> (Mín:
                  R$ {hoveredRecord.minPrice.toFixed(2)} | Máx: R${' '}
                  {hoveredRecord.maxPrice.toFixed(2)}) · Base P0: R${' '}
                  {hoveredRecord.contractBaseP0.toFixed(2)}/L
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-[10px] uppercase text-slate-500 block">Variação Bruta</span>
                <span
                  className={`font-mono-tabular text-base font-extrabold ${
                    hoveredRecord.triggerFired
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {hoveredRecord.deltaPercent >= 0 ? '+' : ''}
                  {hoveredRecord.deltaPercent.toFixed(2)}%
                </span>
              </div>

              <button
                onClick={() => onSelectRecord(hoveredRecord)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors shrink-0"
              >
                Simular este Mês
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer Info Notice */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-[#283548] flex-wrap gap-2">
        <div className="flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>
            Fonte de dados: Levantamento Semanal de Preços da ANP - Região Mato Grosso do Sul / Três
            Lagoas.
          </span>
        </div>
        <span className="font-mono text-emerald-600 dark:text-emerald-400">
          Regra de Disparo: ΔD ≥ 8,00% sobre o P0 vigente
        </span>
      </div>
    </div>
  );
}
