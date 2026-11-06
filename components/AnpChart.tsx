'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  TrendingUp,
  AlertTriangle,
  Flame,
  CheckCircle2,
  BarChart3,
  LineChart,
  Info,
  Calendar,
  Layers,
  Sparkles,
  MousePointerClick,
  Filter,
} from 'lucide-react';
import { AnpPriceRecord } from '@/lib/types';

interface AnpChartProps {
  data: AnpPriceRecord[];
  onSelectRecord: (record: AnpPriceRecord) => void;
  selectedRecordId?: string;
}

const MONTH_NAMES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

const MONTH_NAMES_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

// Helper to format date strings cleanly
function formatShortPeriod(period: string): string {
  // Matches "DD/MM a DD/MM/YYYY" or "DD/MM"
  const match = period.match(/^(\d{2})\/(\d{2})/);
  if (match) {
    const day = match[1];
    const monthNum = parseInt(match[2], 10);
    const mName = MONTH_NAMES[monthNum - 1] || match[2];
    return `${day}/${mName}`;
  }
  return period;
}

// Monthly summary representation
interface MonthlyRecord {
  id: string;
  year: number;
  month: number;
  label: string;
  fullLabel: string;
  dieselS10Price: number;
  contractBaseP0: number;
  minPrice: number;
  maxPrice: number;
  deltaPercent: number;
  triggerFired: boolean;
  weeksCount: number;
  sampleRecord: AnpPriceRecord;
}

export function AnpChart({ data, onSelectRecord, selectedRecordId }: AnpChartProps) {
  // Chart Modes & View Controls
  const [viewMode, setViewMode] = useState<'variation' | 'price'>('variation');
  const [granularity, setGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [filterPeriod, setFilterPeriod] = useState<string>('all');
  const [labelDensity, setLabelDensity] = useState<'smart' | 'all' | 'none'>('smart');

  // Interactive Hover State
  const [hoveredRecord, setHoveredRecord] = useState<AnpPriceRecord | null>(null);
  const [hoveredMonthly, setHoveredMonthly] = useState<MonthlyRecord | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Dynamic years detection
  const availableYears = useMemo(() => {
    const setYears = new Set(data.map((d) => d.year));
    return Array.from(setYears).sort((a, b) => b - a);
  }, [data]);

  const yearRangeLabel = useMemo(() => {
    if (availableYears.length === 0) return '';
    if (availableYears.length === 1) return `${availableYears[0]}`;
    return `${availableYears[availableYears.length - 1]}-${availableYears[0]}`;
  }, [availableYears]);

  // Filter raw data
  const filteredRawData = useMemo(() => {
    if (filterPeriod === 'triggers') {
      return data.filter((d) => d.triggerFired);
    }
    if (filterPeriod === 'normal') {
      return data.filter((d) => !d.triggerFired);
    }
    if (filterPeriod === 'last12') {
      // Data is usually descending; last 12 weeks are the top 12
      return data.slice(0, 12);
    }
    if (filterPeriod !== 'all') {
      const yr = parseInt(filterPeriod, 10);
      if (!isNaN(yr)) {
        return data.filter((d) => d.year === yr);
      }
    }
    return data;
  }, [data, filterPeriod]);

  // CHRONOLOGICAL SORTING: Oldest to Newest (Left to Right on X-axis)
  // This solves the critical bug where time flowed backwards in the original chart!
  const chronologicalWeeklyData = useMemo(() => {
    return [...filteredRawData].sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      if (a.month !== b.month) return a.month - b.month;
      const dayA = parseInt(a.period.slice(0, 2), 10) || 0;
      const dayB = parseInt(b.period.slice(0, 2), 10) || 0;
      return dayA - dayB;
    });
  }, [filteredRawData]);

  // MONTHLY AGGREGATION: Group weeks into monthly consolidated bars
  const chronologicalMonthlyData = useMemo(() => {
    const map = new Map<string, AnpPriceRecord[]>();
    chronologicalWeeklyData.forEach((rec) => {
      const key = `${rec.year}-${String(rec.month).padStart(2, '0')}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(rec);
    });

    const result: MonthlyRecord[] = [];
    map.forEach((records, key) => {
      const [yearStr, monthStr] = key.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      const count = records.length;
      const avgPrice = records.reduce((acc, r) => acc + r.dieselS10Price, 0) / count;
      const avgBaseP0 = records.reduce((acc, r) => acc + r.contractBaseP0, 0) / count;
      const minP = Math.min(...records.map((r) => r.minPrice));
      const maxP = Math.max(...records.map((r) => r.maxPrice));
      const delta = ((avgPrice - avgBaseP0) / avgBaseP0) * 100;
      const isTrigger = delta >= 8.0;
      const monthShort = MONTH_NAMES[month - 1] || `Mês ${month}`;

      result.push({
        id: `monthly-${key}`,
        year,
        month,
        label: `${monthShort}/${String(year).slice(2)}`,
        fullLabel: `${MONTH_NAMES_FULL[month - 1]} de ${year}`,
        dieselS10Price: Number(avgPrice.toFixed(2)),
        contractBaseP0: Number(avgBaseP0.toFixed(2)),
        minPrice: Number(minP.toFixed(2)),
        maxPrice: Number(maxP.toFixed(2)),
        deltaPercent: Number(delta.toFixed(2)),
        triggerFired: isTrigger,
        weeksCount: count,
        sampleRecord: records[records.length - 1], // representative record
      });
    });

    return result;
  }, [chronologicalWeeklyData]);

  // Active dataset depending on selected granularity
  const activeDataCount =
    granularity === 'weekly' ? chronologicalWeeklyData.length : chronologicalMonthlyData.length;

  // Key Peak & Min calculations for highlights
  const { peakDelta, minDelta, peakIndex, minIndex } = useMemo(() => {
    if (granularity === 'weekly') {
      if (chronologicalWeeklyData.length === 0) {
        return { peakDelta: 0, minDelta: 0, peakIndex: -1, minIndex: -1 };
      }
      let maxD = -Infinity;
      let minD = Infinity;
      let pIdx = -1;
      let mIdx = -1;
      chronologicalWeeklyData.forEach((d, i) => {
        if (d.deltaPercent > maxD) {
          maxD = d.deltaPercent;
          pIdx = i;
        }
        if (d.deltaPercent < minD) {
          minD = d.deltaPercent;
          mIdx = i;
        }
      });
      return { peakDelta: maxD, minDelta: minD, peakIndex: pIdx, minIndex: mIdx };
    } else {
      if (chronologicalMonthlyData.length === 0) {
        return { peakDelta: 0, minDelta: 0, peakIndex: -1, minIndex: -1 };
      }
      let maxD = -Infinity;
      let minD = Infinity;
      let pIdx = -1;
      let mIdx = -1;
      chronologicalMonthlyData.forEach((d, i) => {
        if (d.deltaPercent > maxD) {
          maxD = d.deltaPercent;
          pIdx = i;
        }
        if (d.deltaPercent < minD) {
          minD = d.deltaPercent;
          mIdx = i;
        }
      });
      return { peakDelta: maxD, minDelta: minD, peakIndex: pIdx, minIndex: mIdx };
    }
  }, [chronologicalWeeklyData, chronologicalMonthlyData, granularity]);

  // Overall Statistics for KPIs
  const stats = useMemo(() => {
    const totalWeekly = chronologicalWeeklyData.length;
    const triggerWeekly = chronologicalWeeklyData.filter((d) => d.triggerFired).length;
    const triggerPctWeekly = totalWeekly > 0 ? (triggerWeekly / totalWeekly) * 100 : 0;
    const avgPriceWeekly =
      totalWeekly > 0
        ? chronologicalWeeklyData.reduce((acc, d) => acc + d.dieselS10Price, 0) / totalWeekly
        : 0;

    const totalMonthly = chronologicalMonthlyData.length;
    const triggerMonthly = chronologicalMonthlyData.filter((d) => d.triggerFired).length;
    const triggerPctMonthly = totalMonthly > 0 ? (triggerMonthly / totalMonthly) * 100 : 0;

    const peakRecord = chronologicalWeeklyData[peakIndex];

    return {
      totalCount: granularity === 'weekly' ? totalWeekly : totalMonthly,
      triggerCount: granularity === 'weekly' ? triggerWeekly : triggerMonthly,
      triggerPct: granularity === 'weekly' ? triggerPctWeekly : triggerPctMonthly,
      peakDelta,
      minDelta,
      peakRecord,
      avgPrice: avgPriceWeekly,
    };
  }, [
    chronologicalWeeklyData,
    chronologicalMonthlyData,
    granularity,
    peakDelta,
    minDelta,
    peakIndex,
  ]);

  // SVG Canvas Dimensions
  const svgWidth = 1000;
  const svgHeight = 380;
  const padding = { top: 40, right: 35, bottom: 65, left: 65 };
  const chartWidth = svgWidth - padding.left - padding.right;
  const chartHeight = svgHeight - padding.top - padding.bottom;

  // Chart Coordinate Scales
  const maxVarVal = useMemo(() => {
    const list =
      granularity === 'weekly'
        ? chronologicalWeeklyData.map((d) => d.deltaPercent)
        : chronologicalMonthlyData.map((d) => d.deltaPercent);
    const highest = Math.max(...list, 10);
    return Math.ceil(highest / 5) * 5 + 2; // e.g. 25% -> 27%
  }, [chronologicalWeeklyData, chronologicalMonthlyData, granularity]);

  const minVarVal = 0; // Baseline 0%

  const { minPriceVal, maxPriceVal } = useMemo(() => {
    const prices =
      granularity === 'weekly'
        ? chronologicalWeeklyData.flatMap((d) => [d.dieselS10Price, d.contractBaseP0])
        : chronologicalMonthlyData.flatMap((d) => [d.dieselS10Price, d.contractBaseP0]);

    if (prices.length === 0) return { minPriceVal: 5.5, maxPriceVal: 8.0 };
    const minP = Math.floor(Math.min(...prices) * 10) / 10 - 0.2;
    const maxP = Math.ceil(Math.max(...prices) * 10) / 10 + 0.2;
    return { minPriceVal: Math.max(4.5, minP), maxPriceVal: Math.max(minP + 1.0, maxP) };
  }, [chronologicalWeeklyData, chronologicalMonthlyData, granularity]);

  // Coordinates helper
  const getX = (index: number, count: number) => {
    if (count <= 1) return padding.left + chartWidth / 2;
    return padding.left + (index / (count - 1)) * chartWidth;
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

  // Line paths for Variation Mode
  const variationPoints = (
    granularity === 'weekly' ? chronologicalWeeklyData : chronologicalMonthlyData
  ).map((d, i) => `${getX(i, activeDataCount)},${getVarY(d.deltaPercent)}`);

  const variationLinePath =
    activeDataCount > 0 ? `M ${variationPoints.join(' L ')}` : '';

  const variationAreaPath =
    activeDataCount > 0
      ? `M ${getX(0, activeDataCount)},${getVarY(0)} L ${variationPoints.join(' L ')} L ${getX(
          activeDataCount - 1,
          activeDataCount
        )},${getVarY(0)} Z`
      : '';

  // Line paths for Price Mode
  const anpPricePoints = (
    granularity === 'weekly' ? chronologicalWeeklyData : chronologicalMonthlyData
  ).map((d, i) => `${getX(i, activeDataCount)},${getPriceY(d.dieselS10Price)}`);

  const basePricePoints = (
    granularity === 'weekly' ? chronologicalWeeklyData : chronologicalMonthlyData
  ).map((d, i) => `${getX(i, activeDataCount)},${getPriceY(d.contractBaseP0)}`);

  const anpPricePath = activeDataCount > 0 ? `M ${anpPricePoints.join(' L ')}` : '';
  const basePricePath = activeDataCount > 0 ? `M ${basePricePoints.join(' L ')}` : '';

  // Spread area between ANP Price and Base P0
  const spreadAreaPath =
    activeDataCount > 0
      ? `M ${anpPricePoints.join(' L ')} L ${[...basePricePoints].reverse().join(' L ')} Z`
      : '';

  // Grouped Month Ticks for X-Axis (eliminates the overlapping text bug)
  const monthBoundaries = useMemo(() => {
    if (granularity !== 'weekly') return [];
    const boundaries: { month: number; year: number; startIndex: number; endIndex: number; midX: number; label: string }[] = [];

    let currentMonth = -1;
    let currentStart = 0;

    chronologicalWeeklyData.forEach((d, idx) => {
      if (d.month !== currentMonth) {
        if (currentMonth !== -1) {
          const prevStart = currentStart;
          const prevEnd = idx - 1;
          const startX = getX(prevStart, activeDataCount);
          const endX = getX(prevEnd, activeDataCount);
          boundaries.push({
            month: currentMonth,
            year: chronologicalWeeklyData[prevStart].year,
            startIndex: prevStart,
            endIndex: prevEnd,
            midX: (startX + endX) / 2,
            label: `${MONTH_NAMES[currentMonth - 1]}`,
          });
        }
        currentMonth = d.month;
        currentStart = idx;
      }
    });

    if (currentMonth !== -1 && chronologicalWeeklyData.length > 0) {
      const prevStart = currentStart;
      const prevEnd = chronologicalWeeklyData.length - 1;
      const startX = getX(prevStart, activeDataCount);
      const endX = getX(prevEnd, activeDataCount);
      boundaries.push({
        month: currentMonth,
        year: chronologicalWeeklyData[prevStart].year,
        startIndex: prevStart,
        endIndex: prevEnd,
        midX: (startX + endX) / 2,
        label: `${MONTH_NAMES[currentMonth - 1]}`,
      });
    }

    return boundaries;
  }, [chronologicalWeeklyData, granularity, activeDataCount]);

  // Handle Bar Click
  const handleRecordClick = (record: AnpPriceRecord) => {
    onSelectRecord(record);
  };

  // Tooltip tracking
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setTooltipPos({ x, y });
  };

  const handleMouseLeave = () => {
    setHoveredRecord(null);
    setHoveredMonthly(null);
    setTooltipPos(null);
  };

  return (
    <div
      ref={containerRef}
      className="relative bg-white dark:bg-[#131923] border border-slate-200 dark:border-[#283548] rounded-xl p-5 shadow-sm space-y-5 transition-colors"
    >
      {/* HEADER & MAIN CONTROLS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              <TrendingUp className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Gráfico Evolutivo: Histórico ANP & Meses com Gatilho
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
                Série Cronológica Oficial
              </span>
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Evolução temporal contínua da cotação do Diesel S-10 contra o limiar contratual de{' '}
            <strong className="text-red-600 dark:text-red-400 font-mono font-bold">8,00%</strong>.
            Clique em qualquer semana ou mês para simular aquele ponto na memória de cálculo.
          </p>
        </div>

        {/* CONTROLS BAR */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Granularity Switch (Weekly vs Monthly Consolidated) */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1c2432] rounded-lg border border-slate-200 dark:border-[#283548]">
            <button
              onClick={() => setGranularity('weekly')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                granularity === 'weekly'
                  ? 'bg-white dark:bg-[#131923] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Exibe todas as coletas semanais da ANP"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Semanal ({chronologicalWeeklyData.length})</span>
            </button>
            <button
              onClick={() => setGranularity('monthly')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                granularity === 'monthly'
                  ? 'bg-white dark:bg-[#131923] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Consolida as coletas por médias mensais"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Mensal ({chronologicalMonthlyData.length} meses)</span>
            </button>
          </div>

          {/* Mode Switch: Variation % vs Price R$/L */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1c2432] rounded-lg border border-slate-200 dark:border-[#283548]">
            <button
              onClick={() => setViewMode('variation')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'variation'
                  ? 'bg-white dark:bg-[#131923] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>% Variação (ΔD)</span>
            </button>
            <button
              onClick={() => setViewMode('price')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'price'
                  ? 'bg-white dark:bg-[#131923] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LineChart className="w-3.5 h-3.5" />
              <span>Preço (R$/L)</span>
            </button>
          </div>

          {/* Label Density Controller */}
          <div className="hidden sm:flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1c2432] rounded-lg border border-slate-200 dark:border-[#283548] text-xs">
            <span className="text-[11px] font-mono text-slate-500 px-1 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" />
              Rótulos:
            </span>
            <button
              onClick={() => setLabelDensity('smart')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer ${
                labelDensity === 'smart'
                  ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
              title="Exibe rótulos nos picos, mínimos e ponto selecionado"
            >
              Destaques
            </button>
            <button
              onClick={() => setLabelDensity('all')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer ${
                labelDensity === 'all'
                  ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
              title="Exibe rótulos em todas as barras"
            >
              Todos
            </button>
            <button
              onClick={() => setLabelDensity('none')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer ${
                labelDensity === 'none'
                  ? 'bg-white dark:bg-[#131923] text-emerald-600 dark:text-emerald-400 shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
              title="Oculta os rótulos do topo (apenas hover)"
            >
              Limpo
            </button>
          </div>
        </div>
      </div>

      {/* FILTER ROW: Dynamic Years & Pre-configured filters */}
      <div className="flex items-center justify-between gap-2 flex-wrap text-xs pt-1 border-t border-slate-100 dark:border-[#283548]/60">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3 text-slate-400" />
            Filtro de Período:
          </span>

          {/* All Periods Button */}
          <button
            onClick={() => setFilterPeriod('all')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
              filterPeriod === 'all'
                ? 'bg-emerald-600 text-white font-bold shadow-xs'
                : 'bg-slate-100 dark:bg-[#1c2432] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#283548]'
            }`}
          >
            Todos {yearRangeLabel ? `(${yearRangeLabel})` : ''}
          </button>

          {/* Dynamic Year Buttons */}
          {availableYears.map((yr) => (
            <button
              key={yr}
              onClick={() => setFilterPeriod(yr.toString())}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                filterPeriod === yr.toString()
                  ? 'bg-emerald-600 text-white font-bold shadow-xs'
                  : 'bg-slate-100 dark:bg-[#1c2432] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#283548]'
              }`}
            >
              Ano {yr}
            </button>
          ))}

          {/* Last 12 Weeks (Quarterly Focus) */}
          <button
            onClick={() => setFilterPeriod('last12')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
              filterPeriod === 'last12'
                ? 'bg-emerald-600 text-white font-bold shadow-xs'
                : 'bg-slate-100 dark:bg-[#1c2432] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#283548]'
            }`}
          >
            Últimas 12 Semanas
          </button>

          {/* Only Triggers Filter */}
          <button
            onClick={() => setFilterPeriod('triggers')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
              filterPeriod === 'triggers'
                ? 'bg-red-500 text-white shadow-xs'
                : 'bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 border border-red-500/20'
            }`}
          >
            <Flame className="w-3 h-3" />
            <span>Gatilhos Disparados (≥ 8%)</span>
          </button>

          {/* Within Threshold Filter */}
          <button
            onClick={() => setFilterPeriod('normal')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all cursor-pointer ${
              filterPeriod === 'normal'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>Dentro do Limiar (&lt; 8%)</span>
          </button>
        </div>

        <div className="text-[11px] text-slate-500 font-mono">
          Exibindo: <strong className="text-slate-800 dark:text-slate-200">{activeDataCount}</strong> {granularity === 'weekly' ? 'semanas' : 'meses'}
        </div>
      </div>

      {/* SUMMARY STAT STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Total Points */}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 block">
            {granularity === 'weekly' ? 'Semanas no Filtro' : 'Meses no Filtro'}
          </span>
          <span className="text-lg font-mono-tabular font-bold text-slate-900 dark:text-white">
            {stats.totalCount} {granularity === 'weekly' ? 'semanas' : 'meses'}
          </span>
          <span className="text-[11px] text-slate-500 block truncate">
            Série histórica Três Lagoas / MS
          </span>
        </div>

        {/* Triggers Fired */}
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30">
          <span className="text-[10px] font-mono uppercase text-red-600 dark:text-red-400 font-bold block flex items-center gap-1">
            <Flame className="w-3 h-3" />
            {granularity === 'weekly' ? 'Semanas com Gatilho (≥ 8%)' : 'Meses com Gatilho (≥ 8%)'}
          </span>
          <span className="text-lg font-mono-tabular font-extrabold text-red-600 dark:text-red-400">
            {stats.triggerCount} {granularity === 'weekly' ? 'semanas' : 'meses'}{' '}
            <span className="text-xs font-normal">({stats.triggerPct.toFixed(1)}%)</span>
          </span>
          <span className="text-[11px] text-red-700/80 dark:text-red-400/80 block">
            Disparos contratuais registrados
          </span>
        </div>

        {/* Peak Variation */}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548]">
          <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 block">
            Pico de Variação (ΔD)
          </span>
          <span className="text-lg font-mono-tabular font-bold text-red-600 dark:text-red-400">
            +{stats.peakDelta.toFixed(2)}%
          </span>
          <span className="text-[11px] text-slate-500 block truncate">
            {stats.peakRecord
              ? `${formatShortPeriod(stats.peakRecord.period)} (R$ ${stats.peakRecord.dieselS10Price.toFixed(2)}/L)`
              : '-'}
          </span>
        </div>

        {/* Average Price */}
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

      {/* GRAPH LEGEND & THRESHOLD NOTICE */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#172030] border border-slate-200 dark:border-[#283548] text-xs gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Legenda do Gráfico:</span>
        </div>

        {viewMode === 'variation' ? (
          <div className="flex items-center gap-3.5 flex-wrap text-xs">
            {/* Red Dashed Line: Trigger Threshold */}
            <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/25 px-2.5 py-1 rounded-md">
              <span className="w-5 border-t-2 border-dashed border-red-500 inline-block"></span>
              <span className="font-mono font-bold text-red-600 dark:text-red-400 text-[11px]">
                Linha Tracejada: Limiar Contratual (+8,00%)
              </span>
            </div>

            {/* Red Bar: Trigger Fired */}
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-red-500 inline-block shadow-xs"></span>
              <span className="text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                Gatilho Disparado (ΔD ≥ 8,00%)
              </span>
            </div>

            {/* Green Bar: Normal */}
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block shadow-xs"></span>
              <span className="text-slate-700 dark:text-slate-300 text-[11px]">
                Dentro do Limiar (&lt; 8,00%)
              </span>
            </div>

            {/* Curve */}
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-emerald-500 inline-block"></span>
              <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                Curva de Evolução Temporal
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3.5 flex-wrap text-xs">
            {/* ANP Average Price */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-emerald-500 inline-block"></span>
              <span className="text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                Preço Diesel S-10 ANP (R$/L)
              </span>
            </div>

            {/* Base P0 Contract Price */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 border-t-2 border-dashed border-slate-500 inline-block"></span>
              <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                Preço Base Contrato (P0)
              </span>
            </div>

            {/* Spread Area */}
            <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded">
              <span className="w-3 h-2 bg-red-500/30 rounded-xs inline-block"></span>
              <span className="text-red-600 dark:text-red-400 font-medium text-[11px]">
                Área de Defasagem / Spread
              </span>
            </div>
          </div>
        )}
      </div>

      {/* SVG INTERACTIVE CANVAS */}
      <div className="relative w-full overflow-x-auto select-none">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto min-w-[750px] font-mono"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        >
          <defs>
            {/* Gradients */}
            <linearGradient id="varGradNew" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.30" />
              <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
            </linearGradient>

            <linearGradient id="barTriggerGradNew" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>

            <linearGradient id="barNormalGradNew" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>

            <linearGradient id="spreadGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#ef4444" stopOpacity="0.05" />
            </linearGradient>
          </defs>

          {/* Trigger Zone Subtle Background Highlight (Above 8%) */}
          {viewMode === 'variation' && (
            <rect
              x={padding.left}
              y={padding.top}
              width={chartWidth}
              height={Math.max(0, triggerThresholdY - padding.top)}
              fill="rgba(239, 68, 68, 0.04)"
              className="pointer-events-none"
            />
          )}

          {/* Month Section Delimiters on Weekly View (Subtle Dividers) */}
          {granularity === 'weekly' &&
            monthBoundaries.map((b, idx) => {
              if (idx === 0) return null;
              const xPos = getX(b.startIndex, activeDataCount) - (chartWidth / activeDataCount) / 2;
              return (
                <g key={`month-boundary-${b.month}-${idx}`}>
                  <line
                    x1={xPos}
                    y1={padding.top}
                    x2={xPos}
                    y2={padding.top + chartHeight}
                    stroke="currentColor"
                    strokeDasharray="2,3"
                    strokeWidth="1"
                    className="text-slate-300 dark:text-slate-700/60"
                  />
                </g>
              );
            })}

          {/* Y-AXIS GRID LINES & LABELS */}
          {viewMode === 'variation' ? (
            <>
              {[0, 5, 8, 10, 15, 20, 25].map((val) => {
                if (val > maxVarVal) return null;
                const y = getVarY(val);
                const isThreshold = val === 8;
                return (
                  <g key={`y-grid-${val}`}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={svgWidth - padding.right}
                      y2={y}
                      stroke={isThreshold ? '#ef4444' : 'currentColor'}
                      strokeDasharray={isThreshold ? '6,4' : '2,4'}
                      strokeWidth={isThreshold ? '2' : '1'}
                      className={
                        isThreshold ? 'opacity-90' : 'text-slate-200 dark:text-slate-800'
                      }
                    />
                    <text
                      x={padding.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      className={`text-[11px] font-mono-tabular ${
                        isThreshold
                          ? 'fill-red-500 font-bold'
                          : 'fill-slate-400 dark:fill-slate-500'
                      }`}
                    >
                      {val}%
                    </text>

                    {/* Threshold label flag at the right side */}
                    {isThreshold && (
                      <g transform={`translate(${svgWidth - padding.right + 6}, ${y + 3})`}>
                        <rect
                          x="0"
                          y="-9"
                          width="24"
                          height="14"
                          rx="3"
                          fill="#ef4444"
                          className="shadow-xs"
                        />
                        <text
                          x="12"
                          y="1"
                          textAnchor="middle"
                          className="text-[9px] fill-white font-bold font-mono"
                        >
                          8%
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </>
          ) : (
            /* Price View Y-Axis Grid */
            <>
              {[5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0].map((val) => {
                if (val < minPriceVal || val > maxPriceVal) return null;
                const y = getPriceY(val);
                return (
                  <g key={`y-price-${val}`}>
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
                      className="text-[11px] fill-slate-400 dark:fill-slate-500 font-mono-tabular"
                    >
                      R$ {val.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {/* ========================================================= */}
          {/* VIEW MODE 1: % VARIATION (BARS + CURVE + SMART LABELS)     */}
          {/* ========================================================= */}
          {viewMode === 'variation' && (
            <>
              {/* Background Gradient Area under curve */}
              <path d={variationAreaPath} fill="url(#varGradNew)" />

              {/* Trend Curve */}
              <path
                d={variationLinePath}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                className="opacity-70"
              />

              {/* WEEKLY BARS PLOT */}
              {granularity === 'weekly' &&
                chronologicalWeeklyData.map((d, i) => {
                  const x = getX(i, activeDataCount);
                  const barWidth = Math.max(
                    6,
                    Math.min(22, (chartWidth / activeDataCount) * 0.65)
                  );
                  const barHeight = chartHeight - (getVarY(d.deltaPercent) - padding.top);
                  const y = getVarY(d.deltaPercent);
                  const isSelected = selectedRecordId === d.id;
                  const isHovered = hoveredRecord?.id === d.id;
                  const isPeak = i === peakIndex;
                  const isMin = i === minIndex;

                  // Label Visibility Rules (avoids horizontal label overlap!)
                  const shouldShowLabel =
                    labelDensity === 'all' ||
                    (labelDensity === 'smart' &&
                      (isPeak || isMin || isSelected || isHovered || activeDataCount <= 16));

                  return (
                    <g
                      key={d.id}
                      className="cursor-pointer group"
                      onClick={() => handleRecordClick(d)}
                      onMouseEnter={() => {
                        setHoveredRecord(d);
                        setHoveredMonthly(null);
                      }}
                    >
                      {/* Interactive Hover Guideline */}
                      <line
                        x1={x}
                        y1={padding.top}
                        x2={x}
                        y2={padding.top + chartHeight}
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className={`text-emerald-500 transition-opacity ${
                          isHovered || isSelected ? 'opacity-70' : 'opacity-0'
                        }`}
                      />

                      {/* Main Bar */}
                      <rect
                        x={x - barWidth / 2}
                        y={y}
                        width={barWidth}
                        height={Math.max(3, barHeight)}
                        rx="3"
                        fill={
                          d.triggerFired
                            ? 'url(#barTriggerGradNew)'
                            : 'url(#barNormalGradNew)'
                        }
                        className={`transition-all ${
                          isHovered || isSelected
                            ? 'opacity-100 filter drop-shadow(0 0 6px rgba(239, 68, 68, 0.4))'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                      />

                      {/* Apex Circle */}
                      <circle
                        cx={x}
                        cy={y}
                        r={isSelected || isHovered ? 6 : isPeak ? 4.5 : 3.5}
                        fill={d.triggerFired ? '#ef4444' : '#10b981'}
                        stroke="#ffffff"
                        strokeWidth={isSelected || isHovered ? '2' : '1.5'}
                      />

                      {/* SMART VALUE LABEL (Clean, without colliding!) */}
                      {shouldShowLabel && (
                        <g transform={`translate(${x}, ${y - 10})`}>
                          {isPeak ? (
                            // Special Peak Highlight Badge
                            <g>
                              <rect
                                x="-24"
                                y="-15"
                                width="48"
                                height="15"
                                rx="3"
                                fill="#dc2626"
                                className="shadow-xs"
                              />
                              <text
                                x="0"
                                y="-4"
                                textAnchor="middle"
                                className="text-[9px] font-mono-tabular font-extrabold fill-white"
                              >
                                +{d.deltaPercent.toFixed(1)}%
                              </text>
                            </g>
                          ) : (
                            <text
                              x="0"
                              y="-2"
                              textAnchor="middle"
                              className={`text-[9.5px] font-mono-tabular font-bold ${
                                isSelected || isHovered
                                  ? 'fill-emerald-500 font-extrabold text-[11px]'
                                  : d.triggerFired
                                  ? 'fill-red-600 dark:fill-red-400'
                                  : 'fill-slate-600 dark:fill-slate-300'
                              }`}
                            >
                              +{d.deltaPercent.toFixed(1)}%
                            </text>
                          )}
                        </g>
                      )}
                    </g>
                  );
                })}

              {/* MONTHLY CONSOLIDATED BARS PLOT */}
              {granularity === 'monthly' &&
                chronologicalMonthlyData.map((d, i) => {
                  const x = getX(i, activeDataCount);
                  const barWidth = Math.max(
                    20,
                    Math.min(52, (chartWidth / activeDataCount) * 0.55)
                  );
                  const barHeight = chartHeight - (getVarY(d.deltaPercent) - padding.top);
                  const y = getVarY(d.deltaPercent);
                  const isHovered = hoveredMonthly?.id === d.id;
                  const isPeak = i === peakIndex;

                  return (
                    <g
                      key={d.id}
                      className="cursor-pointer group"
                      onClick={() => handleRecordClick(d.sampleRecord)}
                      onMouseEnter={() => {
                        setHoveredMonthly(d);
                        setHoveredRecord(d.sampleRecord);
                      }}
                    >
                      {/* Vertical Guideline */}
                      <line
                        x1={x}
                        y1={padding.top}
                        x2={x}
                        y2={padding.top + chartHeight}
                        stroke="currentColor"
                        strokeWidth="1"
                        className={`text-emerald-500 transition-opacity ${
                          isHovered ? 'opacity-60' : 'opacity-0'
                        }`}
                      />

                      {/* Bar */}
                      <rect
                        x={x - barWidth / 2}
                        y={y}
                        width={barWidth}
                        height={Math.max(4, barHeight)}
                        rx="4"
                        fill={
                          d.triggerFired
                            ? 'url(#barTriggerGradNew)'
                            : 'url(#barNormalGradNew)'
                        }
                        className={`transition-all ${
                          isHovered ? 'opacity-100 drop-shadow-md' : 'opacity-90 hover:opacity-100'
                        }`}
                      />

                      {/* Apex Circle */}
                      <circle
                        cx={x}
                        cy={y}
                        r={isHovered ? 6 : 4.5}
                        fill={d.triggerFired ? '#ef4444' : '#10b981'}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />

                      {/* Value Label (Full visibility in monthly mode!) */}
                      <text
                        x={x}
                        y={y - 8}
                        textAnchor="middle"
                        className={`text-[10.5px] font-mono-tabular font-bold ${
                          isPeak
                            ? 'fill-red-600 dark:fill-red-400 font-extrabold'
                            : d.triggerFired
                            ? 'fill-red-600 dark:fill-red-400'
                            : 'fill-emerald-600 dark:fill-emerald-400'
                        }`}
                      >
                        +{d.deltaPercent.toFixed(1)}%
                      </text>
                    </g>
                  );
                })}
            </>
          )}

          {/* ========================================================= */}
          {/* VIEW MODE 2: PRICE (DIESEL S-10 VS BASE P0 SPREAD)        */}
          {/* ========================================================= */}
          {viewMode === 'price' && (
            <>
              {/* Spread Area Fill */}
              <path d={spreadAreaPath} fill="url(#spreadGrad)" />

              {/* Base P0 Line */}
              <path
                d={basePricePath}
                fill="none"
                stroke="#64748b"
                strokeWidth="2"
                strokeDasharray="4,4"
              />

              {/* Diesel S-10 ANP Line */}
              <path
                d={anpPricePath}
                fill="none"
                stroke="#10b981"
                strokeWidth="3"
                className="opacity-90"
              />

              {/* Points for Price View */}
              {(granularity === 'weekly' ? chronologicalWeeklyData : chronologicalMonthlyData).map(
                (d, i) => {
                  const x = getX(i, activeDataCount);
                  const yAnp = getPriceY(d.dieselS10Price);
                  const yBase = getPriceY(d.contractBaseP0);
                  const isHovered =
                    granularity === 'weekly'
                      ? hoveredRecord?.id === d.id
                      : hoveredMonthly?.id === d.id;
                  const isSelected =
                    granularity === 'weekly' && selectedRecordId === d.id;

                  const repRecord =
                    granularity === 'weekly'
                      ? (d as AnpPriceRecord)
                      : (d as MonthlyRecord).sampleRecord;

                  return (
                    <g
                      key={`price-pt-${d.id}`}
                      className="cursor-pointer group"
                      onClick={() => handleRecordClick(repRecord)}
                      onMouseEnter={() => {
                        if (granularity === 'weekly') {
                          setHoveredRecord(d as AnpPriceRecord);
                          setHoveredMonthly(null);
                        } else {
                          setHoveredMonthly(d as MonthlyRecord);
                          setHoveredRecord((d as MonthlyRecord).sampleRecord);
                        }
                      }}
                    >
                      {/* Vertical connector line between Base P0 and ANP */}
                      <line
                        x1={x}
                        y1={yBase}
                        x2={x}
                        y2={yAnp}
                        stroke={d.triggerFired ? '#ef4444' : '#10b981'}
                        strokeWidth={d.triggerFired ? '1.5' : '1'}
                        strokeDasharray="2,2"
                        className="opacity-60"
                      />

                      {/* Point on Base P0 */}
                      <circle cx={x} cy={yBase} r="3" fill="#64748b" />

                      {/* Point on ANP S-10 */}
                      <circle
                        cx={x}
                        cy={yAnp}
                        r={isHovered || isSelected ? 6 : 4}
                        fill={d.triggerFired ? '#ef4444' : '#10b981'}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />

                      {/* Price Label (smart visibility) */}
                      {(activeDataCount <= 16 || isHovered || isSelected || i === peakIndex) && (
                        <text
                          x={x}
                          y={yAnp - 9}
                          textAnchor="middle"
                          className={`text-[9.5px] font-mono-tabular font-bold ${
                            d.triggerFired
                              ? 'fill-red-600 dark:fill-red-400'
                              : 'fill-emerald-600 dark:fill-emerald-400'
                          }`}
                        >
                          R$ {d.dieselS10Price.toFixed(2)}
                        </text>
                      )}
                    </g>
                  );
                }
              )}
            </>
          )}

          {/* ========================================================= */}
          {/* X-AXIS LABELS (PERFECTLY ORGANIZED & LEGIBLE)              */}
          {/* ========================================================= */}
          {/* Mode A: Weekly View with Grouped Month Blocks */}
          {granularity === 'weekly' && (
            <>
              {/* Baseline axis line */}
              <line
                x1={padding.left}
                y1={padding.top + chartHeight}
                x2={svgWidth - padding.right}
                y2={padding.top + chartHeight}
                stroke="currentColor"
                strokeWidth="1"
                className="text-slate-300 dark:text-slate-700"
              />

              {/* Month Header Group Labels (Centered under their weeks) */}
              {monthBoundaries.map((b) => (
                <g key={`month-header-${b.month}`}>
                  <text
                    x={b.midX}
                    y={padding.top + chartHeight + 22}
                    textAnchor="middle"
                    className="text-[11px] font-bold fill-slate-800 dark:fill-slate-200 uppercase tracking-wider"
                  >
                    {b.label}
                  </text>
                  <text
                    x={b.midX}
                    y={padding.top + chartHeight + 35}
                    textAnchor="middle"
                    className="text-[9px] fill-slate-400 dark:fill-slate-500 font-mono"
                  >
                    '{String(b.year).slice(2)}
                  </text>
                </g>
              ))}

              {/* Individual Week Indicators: only show when hovering or on small subsets */}
              {activeDataCount <= 16 &&
                chronologicalWeeklyData.map((d, i) => {
                  const x = getX(i, activeDataCount);
                  return (
                    <text
                      key={`week-tick-${d.id}`}
                      x={x}
                      y={padding.top + chartHeight + 50}
                      textAnchor="middle"
                      className="text-[9px] font-mono fill-slate-400"
                    >
                      {d.period.slice(0, 2)}
                    </text>
                  );
                })}
            </>
          )}

          {/* Mode B: Monthly View with Clean Monthly Labels */}
          {granularity === 'monthly' && (
            <>
              <line
                x1={padding.left}
                y1={padding.top + chartHeight}
                x2={svgWidth - padding.right}
                y2={padding.top + chartHeight}
                stroke="currentColor"
                strokeWidth="1"
                className="text-slate-300 dark:text-slate-700"
              />

              {chronologicalMonthlyData.map((d, i) => {
                const x = getX(i, activeDataCount);
                return (
                  <g key={`m-axis-${d.id}`}>
                    <line
                      x1={x}
                      y1={padding.top + chartHeight}
                      x2={x}
                      y2={padding.top + chartHeight + 5}
                      stroke="currentColor"
                      strokeWidth="1"
                      className="text-slate-300 dark:text-slate-700"
                    />
                    <text
                      x={x}
                      y={padding.top + chartHeight + 20}
                      textAnchor="middle"
                      className="text-[11px] font-bold fill-slate-800 dark:fill-slate-200"
                    >
                      {d.label.split('/')[0]}
                    </text>
                    <text
                      x={x}
                      y={padding.top + chartHeight + 34}
                      textAnchor="middle"
                      className="text-[9px] fill-slate-400 dark:fill-slate-500 font-mono"
                    >
                      '{d.label.split('/')[1]}
                    </text>
                    <text
                      x={x}
                      y={padding.top + chartHeight + 47}
                      textAnchor="middle"
                      className="text-[8.5px] fill-slate-400/80 font-mono"
                    >
                      ({d.weeksCount} sem)
                    </text>
                  </g>
                );
              })}
            </>
          )}
        </svg>

        {/* FLOATING INTERACTIVE TOOLTIP */}
        {tooltipPos && (hoveredRecord || hoveredMonthly) && (
          <div
            className="absolute z-30 pointer-events-none transition-all duration-75"
            style={{
              left: `${Math.min(Math.max(tooltipPos.x + 15, 10), (containerRef.current?.clientWidth || 800) - 280)}px`,
              top: `${Math.max(tooltipPos.y - 120, 15)}px`,
            }}
          >
            <div className="w-64 p-3 rounded-lg bg-slate-900/95 dark:bg-[#0c1017]/95 text-white shadow-xl border border-slate-700 dark:border-[#283548] backdrop-blur-md text-xs space-y-2 animate-in fade-in zoom-in-95 duration-100">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-700/80 pb-1.5">
                <span className="font-bold text-[11px] text-emerald-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {hoveredRecord
                    ? hoveredRecord.period
                    : hoveredMonthly?.fullLabel}
                </span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold ${
                    (hoveredRecord?.triggerFired ?? hoveredMonthly?.triggerFired)
                      ? 'bg-red-500 text-white'
                      : 'bg-emerald-500 text-white'
                  }`}
                >
                  {(hoveredRecord?.triggerFired ?? hoveredMonthly?.triggerFired)
                    ? 'GATILHO ≥ 8%'
                    : 'CONFORME'}
                </span>
              </div>

              {/* Data Values */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase">Diesel S-10</span>
                  <span className="font-bold text-slate-100">
                    R${' '}
                    {(
                      hoveredRecord?.dieselS10Price ?? hoveredMonthly?.dieselS10Price ?? 0
                    ).toFixed(2)}
                    /L
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase">Base P0 Vigente</span>
                  <span className="font-bold text-slate-300">
                    R${' '}
                    {(
                      hoveredRecord?.contractBaseP0 ?? hoveredMonthly?.contractBaseP0 ?? 0
                    ).toFixed(2)}
                    /L
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase">Variação Bruta</span>
                  <span
                    className={`font-bold font-mono-tabular ${
                      (hoveredRecord?.triggerFired ?? hoveredMonthly?.triggerFired)
                        ? 'text-red-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    +
                    {(
                      hoveredRecord?.deltaPercent ?? hoveredMonthly?.deltaPercent ?? 0
                    ).toFixed(2)}
                    %
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase">
                    {hoveredRecord ? 'Pesquisa ANP' : 'Consolidação'}
                  </span>
                  <span className="text-slate-300 truncate block text-[10px]">
                    {hoveredRecord
                      ? hoveredRecord.subRegion.split('-')[1]?.trim() || 'Oficial'
                      : `${hoveredMonthly?.weeksCount} semanas`}
                  </span>
                </div>
              </div>

              {/* Click instruction */}
              <div className="pt-1 border-t border-slate-700/60 flex items-center gap-1 text-[10px] text-emerald-400">
                <MousePointerClick className="w-3 h-3" />
                <span>Clique para simular este ponto</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SELECTED / HOVERED INSPECTION CARD (Bottom Action Bar) */}
      {(hoveredRecord || selectedRecordId) && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1c2432] border border-slate-200 dark:border-[#283548] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
          {(() => {
            const activeRec =
              hoveredRecord ||
              data.find((d) => d.id === selectedRecordId) ||
              chronologicalWeeklyData[0];
            if (!activeRec) return null;

            return (
              <>
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-lg border ${
                      activeRec.triggerFired
                        ? 'bg-red-500/10 border-red-500/30 text-red-500'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                    }`}
                  >
                    {activeRec.triggerFired ? (
                      <AlertTriangle className="w-5 h-5" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white font-sans text-sm">
                        {activeRec.period} ({activeRec.subRegion})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                          activeRec.triggerFired
                            ? 'bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/40'
                            : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
                        }`}
                      >
                        {activeRec.triggerFired
                          ? 'GATILHO CONTRATUAL DISPARADO (≥ 8%)'
                          : 'DENTRO DA FAIXA DE TOLERÂNCIA'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      Diesel ANP: <strong>R$ {activeRec.dieselS10Price.toFixed(2)}/L</strong> (Mín:
                      R$ {activeRec.minPrice.toFixed(2)} | Máx: R$ {activeRec.maxPrice.toFixed(2)}) ·
                      Base P0 Contratual: R$ {activeRec.contractBaseP0.toFixed(2)}/L
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] uppercase text-slate-500 block">Variação ΔD</span>
                    <span
                      className={`font-mono-tabular text-base font-extrabold ${
                        activeRec.triggerFired
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      +{activeRec.deltaPercent.toFixed(2)}%
                    </span>
                  </div>

                  <button
                    onClick={() => handleRecordClick(activeRec)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors shrink-0 cursor-pointer shadow-xs flex items-center gap-1.5"
                  >
                    <MousePointerClick className="w-3.5 h-3.5" />
                    <span>Simular este Ponto</span>
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* FOOTER AUDIT NOTICE */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-[#283548] flex-wrap gap-2">
        <div className="flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>
            Fonte oficial: Levantamento Semanal de Preços de Combustíveis (LPC) ANP - Praça Mato
            Grosso do Sul / Três Lagoas.
          </span>
        </div>
        <span className="font-mono text-emerald-600 dark:text-emerald-400">
          Critério de Disparo: ΔD = ((P1 - P0) / P0) ≥ 8,00%
        </span>
      </div>
    </div>
  );
}
