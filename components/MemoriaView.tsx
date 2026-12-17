'use client';

import { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Fuel,
  MousePointerClick,
  Printer,
  X,
} from 'lucide-react';
import {
  AnpMonthPoint,
  AnpScopeData,
  Contract,
  TariffComputation,
  computeTariffMemory,
  formatAnpPeriodRange,
  formatBrl,
  formatContractVigency,
  formatDec,
  formatInt,
  formatIsoDateBr,
  formatPointMonthYear,
  formatSignedBrl,
  formatSignedPct,
  isContractVigenciaAtiva,
} from '@/lib/contracts-data';
import {
  EASE_OUT_SMOOTH,
  cardGridVariants,
  cardRevealVariants,
  getTableRowTransition,
  headerRevealVariants,
  highlightKpiHover,
  highlightKpiTap,
  kpiCellVariants,
  metricKpiHover,
  metricKpiTap,
  tabContainerVariants,
  tableRowAnimate,
  tableRowInitial,
} from '@/lib/motion-presets';
import { AnimatedNumber } from './AnimatedNumber';
import { MonthlyDeviationChart } from './MonthlyDeviationChart';

interface MemoriaViewProps {
  contract: Contract;
  anp: AnpScopeData;
  calc: TariffComputation;
  onOpenPrintPreview: () => void;
  onNavigateToContracts: () => void;
}

export function MemoriaView({
  contract,
  anp,
  calc,
  onOpenPrintPreview,
  onNavigateToContracts,
}: MemoriaViewProps) {
  const prefersReduced = useReducedMotion();
  const detailsId = useId();
  const [showDetails, setShowDetails] = useState(false);

  // Local-only month selection from MonthlyDeviationChart (strictly isolated to MemoriaView)
  const contextKey = `${contract.id}|${anp.key}`;
  const [monthSelection, setMonthSelection] = useState<{
    contextKey: string;
    ym: string;
  } | null>(null);

  const selectedYm =
    monthSelection?.contextKey === contextKey ? monthSelection.ym : null;

  const selectedPoint = useMemo(
    () =>
      selectedYm
        ? anp.list.find((pt) => pt.ym === selectedYm) ?? null
        : null,
    [anp.list, selectedYm]
  );

  const activeP1 = selectedPoint ? selectedPoint.p : anp.p1;
  const activeCalc = useMemo(
    () => (selectedPoint ? computeTariffMemory(contract, selectedPoint.p) : calc),
    [selectedPoint, contract, calc]
  );

  const handleSelectChartMonth = (point: AnpMonthPoint | null) => {
    setMonthSelection(point ? { contextKey, ym: point.ym } : null);
  };

  const isVigenciaAtiva = isContractVigenciaAtiva(contract);
  const startDateBr = formatIsoDateBr(contract.vigStart);
  const endDateBr = formatIsoDateBr(contract.vigEnd);

  const thresholdBarRatio = Math.min(
    1,
    Math.max(0.03, Math.max(0, calc.grossPct) / Math.max(calc.thPct, 1))
  );

  return (
    <motion.div
      variants={tabContainerVariants}
      initial={prefersReduced ? false : 'hidden'}
      animate="visible"
      className="space-y-6"
    >
      {/* Header */}
      <motion.div
        variants={headerRevealVariants}
        className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#eaeeec] dark:border-[#1f2623]"
      >
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-[family-name:var(--font-display)] text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-[#111614] dark:text-[#f1f5f3] [text-wrap:balance]">
              Memória de cálculo e reajuste tarifário
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium whitespace-nowrap ${
                calc.trig
                  ? 'text-[#c4242a] dark:text-[#f05252]'
                  : 'text-[#167a45] dark:text-[#22a861]'
              }`}
            >
              {calc.trig ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{calc.trig ? 'Gatilho atingido' : 'Em conformidade'}</span>
            </span>
            {!isVigenciaAtiva && (
              <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#b45309] dark:text-[#f59e0b] whitespace-nowrap">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Fora de vigência</span>
              </span>
            )}
          </div>

          <p className="text-[14px] leading-[21px] text-[#56615b] dark:text-[#93a098] tabular-nums-strict">
            Última atualização oficial ANP ({anp.shortLabel} · coleta {anp.collectionDate}) comparada à base contratual de {contract.shortCode}.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPrintPreview}
            className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[#111614] dark:text-[#f1f5f3] text-[13px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#167a45] focus-visible:outline-offset-2"
          >
            <Printer className="w-3.5 h-3.5 text-[#56615b] dark:text-[#93a098]" />
            <span>Imprimir dossiê A4</span>
          </button>
        </div>
      </motion.div>

      {/* PRIMARY FOCUS: 2 Hero Cards answering the 2 core questions */}
      <motion.div
        variants={cardGridVariants}
        className="grid grid-cols-1 lg:grid-cols-2 gap-4"
      >
        {/* Hero Card 1: Preço do diesel na última atualização da ANP */}
        <motion.div
          variants={cardRevealVariants}
          whileHover={prefersReduced ? undefined : highlightKpiHover}
          whileTap={prefersReduced ? undefined : highlightKpiTap}
          className="group relative overflow-hidden rounded-xl border border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139] bg-[#f8faf9] dark:bg-[#151c19] p-5 sm:p-6 min-w-0 flex flex-col justify-between shadow-none hover:shadow-md hover:shadow-[#167a45]/[0.05] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
          />

          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#3b4540] dark:text-[#b7c4bd]">
                <Fuel className="w-4 h-4 text-[#167a45] dark:text-[#22a861] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110" />
                <span>Preço do diesel na última atualização da ANP</span>
              </div>
              <span className="font-mono text-[12px] text-[#56615b] dark:text-[#89968f] tabular-nums-strict whitespace-nowrap">
                {anp.shortLabel} · {anp.collectionDate}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5 origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
                <span className="text-[38px] leading-[42px] font-semibold tracking-[-0.03em] text-[#111614] dark:text-[#f1f5f3] tabular-nums-strict">
                  <AnimatedNumber value={anp.p1} formatter={formatBrl} />
                </span>
                <span className="text-[14px] font-normal text-[#68736d] dark:text-[#84928a]">
                  /Litro
                </span>
              </div>
              <span className="text-[12.5px] text-[#56615b] dark:text-[#93a098]">
                {anp.sourceLabel}
              </span>
            </div>
          </div>

          <div className="mt-5 pt-3.5 border-t border-[#e5eae7] dark:border-[#212a26] grid grid-cols-2 gap-4 text-[12.5px] tabular-nums-strict">
            <div>
              <div className="text-[#68736d] dark:text-[#84928a]">
                Base contratual (P0)
              </div>
              <div className="mt-0.5 font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                <AnimatedNumber value={contract.p0} formatter={formatBrl} />
                /L · {contract.p0Date}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[#68736d] dark:text-[#84928a]">
                Variação acumulada (ΔD)
              </div>
              <div
                className={`mt-0.5 font-mono font-semibold transition-colors duration-200 ${
                  calc.trig
                    ? 'text-[#c4242a] dark:text-[#f05252]'
                    : 'text-[#111614] dark:text-[#f1f5f3]'
                }`}
              >
                <AnimatedNumber
                  value={calc.grossPct}
                  formatter={(v) => formatSignedPct(v, 2)}
                />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Hero Card 2: Houve gatilho de reajuste? */}
        <motion.div
          variants={cardRevealVariants}
          whileHover={prefersReduced ? undefined : highlightKpiHover}
          whileTap={prefersReduced ? undefined : highlightKpiTap}
          className="group relative overflow-hidden rounded-xl border border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139] bg-[#f8faf9] dark:bg-[#151c19] p-5 sm:p-6 min-w-0 flex flex-col justify-between shadow-none hover:shadow-md hover:shadow-[#167a45]/[0.05] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out ${
              calc.trig
                ? 'bg-[#c4242a] dark:bg-[#f05252]'
                : 'bg-[#167a45] dark:bg-[#22a861]'
            }`}
          />

          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#3b4540] dark:text-[#b7c4bd]">
                {calc.trig ? (
                  <AlertTriangle className="w-4 h-4 text-[#c4242a] dark:text-[#f05252] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#167a45] dark:text-[#22a861] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110" />
                )}
                <span>Houve gatilho de reajuste?</span>
              </div>
              <span className="font-mono text-[12px] text-[#56615b] dark:text-[#89968f] tabular-nums-strict whitespace-nowrap">
                Limiar ≥ +
                <AnimatedNumber
                  value={calc.thPct}
                  formatter={(v) => `${formatDec(v, 1)}%`}
                />
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={calc.trig ? 'trig-yes' : 'trig-no'}
                  initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_SMOOTH }}
                  className={`font-[family-name:var(--font-display)] text-[32px] leading-[36px] font-semibold tracking-[-0.03em] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px] ${
                    calc.trig
                      ? 'text-[#c4242a] dark:text-[#f05252]'
                      : 'text-[#167a45] dark:text-[#22a861]'
                  }`}
                >
                  {calc.trig ? 'Sim — Gatilho atingido' : 'Não — Sem gatilho'}
                </motion.div>
              </AnimatePresence>

              <span className="text-[12.5px] text-[#56615b] dark:text-[#93a098] tabular-nums-strict">
                Disparo em{' '}
                <AnimatedNumber value={calc.triggerPrice} formatter={formatBrl} />
                /L
              </span>
            </div>

            {/* Clean linear threshold gauge */}
            <div className="mt-3.5">
              <div className="h-1.5 w-full rounded-full bg-[#e3e8e5] dark:bg-[#222b27] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: thresholdBarRatio }}
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: '0% 50%' }}
                  className={`h-full rounded-full ${
                    calc.trig
                      ? 'bg-[#c4242a] dark:bg-[#f05252]'
                      : 'bg-[#167a45] dark:bg-[#22a861]'
                  }`}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#e5eae7] dark:border-[#212a26] grid grid-cols-2 gap-4 text-[12.5px] tabular-nums-strict">
            <div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={calc.trig ? 'excess-label' : 'margin-label'}
                  initial={prefersReduced ? false : { opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_SMOOTH }}
                  className="text-[#68736d] dark:text-[#84928a]"
                >
                  {calc.trig ? 'Acima do disparo' : 'Falta para o disparo'}
                </motion.div>
              </AnimatePresence>
              <div className="mt-0.5 font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                {calc.trig ? (
                  <>
                    <AnimatedNumber
                      value={Math.max(0, anp.p1 - calc.triggerPrice)}
                      formatter={(v) => `+${formatBrl(v)}`}
                    />
                    /L
                  </>
                ) : (
                  <>
                    <AnimatedNumber
                      value={Math.max(0, calc.triggerPrice - anp.p1)}
                      formatter={formatBrl}
                    />
                    /L
                  </>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[#68736d] dark:text-[#84928a]">
                {calc.trig ? 'Repasse aplicável' : 'Repasse previsto (ref.)'}
              </div>
              <div
                className={`mt-0.5 font-mono font-semibold ${
                  calc.trig
                    ? 'text-[#c4242a] dark:text-[#f05252]'
                    : 'text-[#167a45] dark:text-[#22a861]'
                }`}
              >
                <AnimatedNumber
                  value={calc.netPct}
                  formatter={(v) => formatSignedPct(v, 2)}
                />
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>

      {/* SECONDARY TIER: Quieter 4-Col Operational KPI Cards (preserving hover/tap card animations) */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-medium uppercase tracking-[0.04em] text-[#68736d] dark:text-[#7f8c85]">
              Resumo tarifário e memória em segundo plano
            </span>
            {selectedPoint && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#e8f5ee] dark:bg-[#152d21] border border-[#9fd4b6] dark:border-[#24593d] text-[11.5px] font-medium text-[#167a45] dark:text-[#22a861] tabular-nums-strict">
                <span>
                  Base do gráfico: {formatPointMonthYear(selectedPoint)} (
                  {formatBrl(selectedPoint.p)}/L ·{' '}
                  {formatSignedPct(activeCalc.grossPct, 2)})
                </span>
                <button
                  type="button"
                  onClick={() => setMonthSelection(null)}
                  aria-label="Voltar para última atualização oficial"
                  className="inline-flex items-center justify-center rounded-full hover:bg-[#167a45]/15 p-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>
          <button
            type="button"
            aria-expanded={showDetails}
            aria-controls={detailsId}
            onClick={() => setShowDetails((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-[#d8dfdb] dark:border-[#26302b] bg-white dark:bg-[#171e1b] hover:bg-[#f5f8f6] dark:hover:bg-[#1e2723] text-[12px] font-medium text-[#3b4540] dark:text-[#b7c4bd] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <span>
              {showDetails
                ? 'Ocultar memória de cálculo e gráficos'
                : 'Ver memória de cálculo e gráficos'}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                showDetails ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        <motion.div
          variants={cardGridVariants}
          className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 transition-opacity duration-200 ${
            selectedPoint ? 'opacity-100' : 'opacity-90 hover:opacity-100'
          }`}
        >
          {/* Secondary KPI 1: Reajuste Previsto */}
          <motion.div
            variants={kpiCellVariants}
            whileHover={prefersReduced ? undefined : metricKpiHover}
            whileTap={prefersReduced ? undefined : metricKpiTap}
            className={`group relative overflow-hidden rounded-xl border bg-white dark:bg-[#121715] p-4 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform ${
              selectedPoint
                ? 'border-[#9fd4b6] dark:border-[#24593d]'
                : 'border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139]'
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
            />
            <div className="text-[12px] font-medium text-[#68736d] dark:text-[#89968f]">
              Reajuste na Tarifa
            </div>
            <div className="mt-1.5 text-[22px] leading-[26px] font-medium tracking-[-0.02em] text-[#167a45] dark:text-[#22a861] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
              <AnimatedNumber
                value={activeCalc.netPct}
                formatter={(v) => formatSignedPct(v, 2)}
              />
            </div>
            <div className="mt-1.5 text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
              Peso:{' '}
              <AnimatedNumber
                value={contract.w * 100}
                formatter={(v) => `${formatDec(v, 2)}%`}
              />{' '}
              · Fator{' '}
              <AnimatedNumber
                value={activeCalc.mult}
                formatter={(v) => formatDec(v, 4)}
              />
            </div>
          </motion.div>

          {/* Secondary KPI 2: Nova Tarifa Prancha */}
          <motion.div
            variants={kpiCellVariants}
            whileHover={prefersReduced ? undefined : metricKpiHover}
            whileTap={prefersReduced ? undefined : metricKpiTap}
            className={`group relative overflow-hidden rounded-xl border bg-white dark:bg-[#121715] p-4 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform ${
              selectedPoint
                ? 'border-[#9fd4b6] dark:border-[#24593d]'
                : 'border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139]'
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
            />
            <div className="text-[12px] font-medium text-[#68736d] dark:text-[#89968f]">
              Tarifa Prancha
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 text-[22px] leading-[26px] font-medium tracking-[-0.02em] text-[#111614] dark:text-[#f1f5f3] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
              <AnimatedNumber value={activeCalc.rp} formatter={formatBrl} />
              <span className="text-[12px] font-normal text-[#68736d] dark:text-[#84928a]">
                /km
              </span>
            </div>
            <div className="mt-1.5 text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
              Vigente: <AnimatedNumber value={contract.prancha} formatter={formatBrl} /> (
              <AnimatedNumber value={activeCalc.dp} formatter={formatSignedBrl} />)
            </div>
          </motion.div>

          {/* Secondary KPI 3: Nova Tarifa Plataforma */}
          <motion.div
            variants={kpiCellVariants}
            whileHover={prefersReduced ? undefined : metricKpiHover}
            whileTap={prefersReduced ? undefined : metricKpiTap}
            className={`group relative overflow-hidden rounded-xl border bg-white dark:bg-[#121715] p-4 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform ${
              selectedPoint
                ? 'border-[#9fd4b6] dark:border-[#24593d]'
                : 'border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139]'
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
            />
            <div className="text-[12px] font-medium text-[#68736d] dark:text-[#89968f]">
              Tarifa Plataforma
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 text-[22px] leading-[26px] font-medium tracking-[-0.02em] text-[#111614] dark:text-[#f1f5f3] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
              <AnimatedNumber value={activeCalc.rl} formatter={formatBrl} />
              <span className="text-[12px] font-normal text-[#68736d] dark:text-[#84928a]">
                /km
              </span>
            </div>
            <div className="mt-1.5 text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
              Vigente: <AnimatedNumber value={contract.plat} formatter={formatBrl} /> (
              <AnimatedNumber value={activeCalc.dl} formatter={formatSignedBrl} />)
            </div>
          </motion.div>

          {/* Secondary KPI 4: Impacto Projetado na Frota */}
          <motion.div
            variants={kpiCellVariants}
            whileHover={prefersReduced ? undefined : metricKpiHover}
            whileTap={prefersReduced ? undefined : metricKpiTap}
            className={`group relative overflow-hidden rounded-xl border bg-white dark:bg-[#121715] p-4 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform ${
              selectedPoint
                ? 'border-[#9fd4b6] dark:border-[#24593d]'
                : 'border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139]'
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
            />
            <div className="text-[12px] font-medium text-[#68736d] dark:text-[#89968f]">
              Impacto Projetado (Frota)
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 text-[22px] leading-[26px] font-medium tracking-[-0.02em] text-[#111614] dark:text-[#f1f5f3] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
              <AnimatedNumber
                value={activeCalc.fleetMonthlyImpact}
                formatter={formatSignedBrl}
              />
              <span className="text-[12px] font-normal text-[#68736d] dark:text-[#84928a]">
                /mês
              </span>
            </div>
            <div className="mt-1.5 text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
              <AnimatedNumber value={activeCalc.fleetCount} formatter={formatInt} /> conj. ·{' '}
              <AnimatedNumber value={activeCalc.fleetAnnualImpact} formatter={formatSignedBrl} />/ano
            </div>
          </motion.div>
        </motion.div>
      </div>

      {/* Collapsible Full Calculation Memory, Monthly Chart & Metadata */}
      <AnimatePresence initial={false}>
        {showDetails && (
          <motion.div
            id={detailsId}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT_SMOOTH }}
          >
            <motion.div
              variants={cardGridVariants}
              initial={prefersReduced ? false : 'hidden'}
              animate="visible"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* Left: Formal Calculation Breakdown + Interactive Deviation Chart */}
              <motion.div
                variants={cardRevealVariants}
                className="lg:col-span-7 rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 min-w-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                      Demonstrativo formal de cálculo
                    </h2>
                    {selectedPoint && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#e8f5ee] dark:bg-[#152d21] text-[11px] font-medium text-[#167a45] dark:text-[#22a861]">
                        Base: {formatPointMonthYear(selectedPoint)}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[12px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
                    {contract.code}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-[#e3e8e5] dark:border-[#222a26]">
                        <th className="py-2.5 pr-3 text-left text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                          Etapa da cláusula contratual
                        </th>
                        <th className="py-2.5 px-3 text-left text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                          Critério / Origem
                        </th>
                        <th className="py-2.5 pl-3 text-right text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                          Valor apurado
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eff2f0] dark:divide-[#1b221f] text-[13.5px] tabular-nums-strict">
                      <motion.tr
                        initial={prefersReduced ? false : tableRowInitial}
                        animate={tableRowAnimate}
                        transition={getTableRowTransition(0, 0.08)}
                        className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                      >
                        <td className="py-3 pr-3 text-[#111614] dark:text-[#e6ece9]">
                          Preço-base do contrato (P0)
                        </td>
                        <td className="py-3 px-3 text-[#56615b] dark:text-[#93a098]">
                          Homologado em {contract.p0Date}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-[#111614] dark:text-[#f1f5f3]">
                          <AnimatedNumber value={contract.p0} formatter={formatBrl} />
                          /L
                        </td>
                      </motion.tr>
                      <motion.tr
                        initial={prefersReduced ? false : tableRowInitial}
                        animate={tableRowAnimate}
                        transition={getTableRowTransition(1, 0.08)}
                        className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                      >
                        <td className="py-3 pr-3 text-[#111614] dark:text-[#e6ece9]">
                          {selectedPoint
                            ? `Preço médio ANP (${selectedPoint.fullMonth})`
                            : 'Preço médio atual ANP (P1)'}
                        </td>
                        <td className="py-3 px-3 text-[#56615b] dark:text-[#93a098]">
                          {selectedPoint
                            ? `${anp.regionLabel} · Selecionado no gráfico abaixo`
                            : anp.sourceLabel}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-[#111614] dark:text-[#f1f5f3]">
                          <AnimatedNumber value={activeP1} formatter={formatBrl} />
                          /L
                        </td>
                      </motion.tr>
                      <motion.tr
                        initial={prefersReduced ? false : tableRowInitial}
                        animate={tableRowAnimate}
                        transition={getTableRowTransition(2, 0.08)}
                        className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                      >
                        <td className="py-3 pr-3 text-[#111614] dark:text-[#e6ece9]">
                          Variação total do diesel (ΔD)
                        </td>
                        <td className="py-3 px-3 text-[#56615b] dark:text-[#93a098]">
                          (<AnimatedNumber value={activeP1} formatter={formatBrl} /> −{' '}
                          <AnimatedNumber value={contract.p0} formatter={formatBrl} />) ÷{' '}
                          <AnimatedNumber value={contract.p0} formatter={formatBrl} />
                        </td>
                        <td
                          className={`py-3 pl-3 text-right font-mono font-medium ${
                            activeCalc.trig
                              ? 'text-[#c4242a] dark:text-[#f05252]'
                              : 'text-[#111614] dark:text-[#f1f5f3]'
                          }`}
                        >
                          <AnimatedNumber
                            value={activeCalc.grossPct}
                            formatter={(v) => formatSignedPct(v, 4)}
                          />
                        </td>
                      </motion.tr>
                      <motion.tr
                        initial={prefersReduced ? false : tableRowInitial}
                        animate={tableRowAnimate}
                        transition={getTableRowTransition(3, 0.08)}
                        className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                      >
                        <td className="py-3 pr-3 text-[#111614] dark:text-[#e6ece9]">
                          Impacto proporcional na tarifa
                        </td>
                        <td className="py-3 px-3 text-[#56615b] dark:text-[#93a098]">
                          ΔD ×{' '}
                          <AnimatedNumber
                            value={contract.w * 100}
                            formatter={(v) => `${formatDec(v, 2)}%`}
                          />{' '}
                          (peso do diesel)
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-[#111614] dark:text-[#f1f5f3]">
                          <AnimatedNumber
                            value={activeCalc.netPct}
                            formatter={(v) => formatSignedPct(v, 4)}
                          />
                        </td>
                      </motion.tr>
                      <motion.tr
                        initial={prefersReduced ? false : tableRowInitial}
                        animate={tableRowAnimate}
                        transition={getTableRowTransition(4, 0.08)}
                        className="border-t border-[#d8dfdb] dark:border-[#2a332f]"
                      >
                        <td className="pt-3.5 pb-1 pr-3 font-semibold text-[#111614] dark:text-[#f1f5f3]">
                          Reajuste final estimado
                        </td>
                        <td className="pt-3.5 pb-1 px-3 text-[#56615b] dark:text-[#93a098]">
                          Fator multiplicador{' '}
                          <AnimatedNumber
                            value={activeCalc.mult}
                            formatter={(v) => formatDec(v, 4)}
                          />
                        </td>
                        <td className="pt-3.5 pb-1 pl-3 text-right font-mono font-semibold text-[#167a45] dark:text-[#22a861]">
                          <AnimatedNumber
                            value={activeCalc.netPct}
                            formatter={(v) => formatSignedPct(v, 2)}
                          />
                        </td>
                      </motion.tr>
                    </tbody>
                  </table>
                </div>

                {/* Interactive Monthly Deviation Bar Chart */}
                <div className="mt-6 pt-5 border-t border-[#eff2f0] dark:border-[#1f2623]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                    <span className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
                      Desvio mensal do diesel sobre a base ({formatAnpPeriodRange(anp.list)})
                    </span>
                    <span className="text-[12px] text-[#68736d] dark:text-[#84928a]">
                      Verde: meses acima de +
                      <AnimatedNumber
                        value={calc.thPct}
                        formatter={(v) => `${formatDec(v, 1)}%`}
                      />
                    </span>
                  </div>

                  {/* Interactive Selection Legend (local to Memória de Cálculo only) */}
                  <div className="mb-3 rounded-lg border border-[#e6ebe8] dark:border-[#202824] bg-[#f8faf9] dark:bg-[#151c19] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="inline-flex items-center gap-1.5 text-[#3b4540] dark:text-[#b7c4bd]">
                      <MousePointerClick className="w-3.5 h-3.5 text-[#167a45] dark:text-[#22a861] shrink-0" />
                      <span>
                        {selectedPoint ? (
                          <>
                            <strong className="font-semibold text-[#111614] dark:text-[#f1f5f3]">
                              {selectedPoint.fullMonth} selecionado:
                            </strong>{' '}
                            o Resumo Tarifário, o Demonstrativo e a Aplicação nas Tarifas desta tela estão usando{' '}
                            <span className="font-mono font-medium">
                              {formatBrl(selectedPoint.p)}/L
                            </span>{' '}
                            ({formatSignedPct(activeCalc.grossPct, 2)}) como base.
                          </>
                        ) : (
                          'Clique em uma barra/mês para atualizar o Resumo Tarifário, o Demonstrativo de Cálculo e a Aplicação nas Tarifas apenas nesta tela.'
                        )}
                      </span>
                    </div>

                    {selectedPoint && (
                      <button
                        type="button"
                        onClick={() => setMonthSelection(null)}
                        className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] hover:bg-[#f2f5f3] dark:hover:bg-[#1e2723] text-[11.5px] font-medium text-[#111614] dark:text-[#f1f5f3] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Voltar à última atualização</span>
                      </button>
                    )}
                  </div>

                  <MonthlyDeviationChart
                    points={anp.list}
                    p0={contract.p0}
                    thresholdPct={calc.thPct}
                    dieselWeight={contract.w}
                    selectedYm={selectedYm}
                    onSelectMonth={handleSelectChartMonth}
                  />
                </div>
              </motion.div>

              {/* Right: Tariff Application + Contract Metadata Summary */}
              <motion.div
                variants={cardRevealVariants}
                className="lg:col-span-5 rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 min-w-0"
              >
                <div className="flex items-baseline justify-between gap-2 mb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                      Aplicação nas tarifas por km
                    </h2>
                    {selectedPoint && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#e8f5ee] dark:bg-[#152d21] text-[11px] font-medium text-[#167a45] dark:text-[#22a861]">
                        {formatPointMonthYear(selectedPoint)}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[12px] font-medium text-[#167a45] dark:text-[#22a861] tabular-nums-strict">
                    <AnimatedNumber
                      value={activeCalc.mult}
                      formatter={(v) => `×${formatDec(v, 4)}`}
                    />
                  </span>
                </div>

                <div className="space-y-3">
                  {/* Prancha Row */}
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.14, ease: EASE_OUT_SMOOTH }}
                    className="rounded-lg bg-[#f6f8f7] dark:bg-[#171e1b] px-4 py-3.5 flex items-center justify-between gap-3 tabular-nums-strict"
                  >
                    <div>
                      <div className="text-[14px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        Transporte Prancha
                      </div>
                      <div className="text-[12px] text-[#56615b] dark:text-[#93a098] mt-0.5">
                        Vigente:{' '}
                        <AnimatedNumber
                          value={contract.prancha}
                          formatter={formatBrl}
                        />
                        /km
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[20px] leading-[24px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        <AnimatedNumber value={activeCalc.rp} formatter={formatBrl} />
                        <span className="text-[12.5px] font-normal text-[#68736d] dark:text-[#84928a]">
                          /km
                        </span>
                      </div>
                      <div className="text-[12px] font-mono font-medium text-[#167a45] dark:text-[#22a861] mt-0.5">
                        <AnimatedNumber
                          value={activeCalc.dp}
                          formatter={formatSignedBrl}
                        />
                        /km
                      </div>
                    </div>
                  </motion.div>

                  {/* Plataforma Row */}
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.2, ease: EASE_OUT_SMOOTH }}
                    className="rounded-lg bg-[#f6f8f7] dark:bg-[#171e1b] px-4 py-3.5 flex items-center justify-between gap-3 tabular-nums-strict"
                  >
                    <div>
                      <div className="text-[14px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        Transporte Plataforma
                      </div>
                      <div className="text-[12px] text-[#56615b] dark:text-[#93a098] mt-0.5">
                        Vigente:{' '}
                        <AnimatedNumber value={contract.plat} formatter={formatBrl} />
                        /km
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[20px] leading-[24px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                        <AnimatedNumber value={activeCalc.rl} formatter={formatBrl} />
                        <span className="text-[12.5px] font-normal text-[#68736d] dark:text-[#84928a]">
                          /km
                        </span>
                      </div>
                      <div className="text-[12px] font-mono font-medium text-[#167a45] dark:text-[#22a861] mt-0.5">
                        <AnimatedNumber
                          value={activeCalc.dl}
                          formatter={formatSignedBrl}
                        />
                        /km
                      </div>
                    </div>
                  </motion.div>
                </div>

                {/* Contract Metadata Summary */}
                <dl className="mt-5 pt-5 border-t border-[#eff2f0] dark:border-[#1f2623] space-y-2.5 text-[13px] tabular-nums-strict">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#56615b] dark:text-[#93a098]">Cliente</dt>
                    <dd className="font-medium text-[#111614] dark:text-[#f1f5f3] text-right">
                      {contract.client}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#56615b] dark:text-[#93a098]">
                      Situação do contrato
                    </dt>
                    <dd
                      className={`font-medium text-right ${
                        isVigenciaAtiva
                          ? 'text-[#167a45] dark:text-[#22a861]'
                          : 'text-[#b45309] dark:text-[#f59e0b]'
                      }`}
                    >
                      {isVigenciaAtiva ? 'Em vigência' : 'Fora de vigência'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#56615b] dark:text-[#93a098]">
                      Vigência da fase
                    </dt>
                    <dd className="font-mono text-[12.5px] text-[#111614] dark:text-[#e1e8e4] text-right">
                      {startDateBr || endDateBr
                        ? `${startDateBr || '—'} → ${endDateBr || (isVigenciaAtiva ? 'Em aberto' : 'Encerrado')}`
                        : formatContractVigency(contract)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#56615b] dark:text-[#93a098]">
                      Praça ANP ativa
                    </dt>
                    <dd className="text-[#111614] dark:text-[#e1e8e4] text-right">
                      {anp.regionLabel}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#56615b] dark:text-[#93a098]">
                      Preço de gatilho
                    </dt>
                    <dd className="font-mono text-[#111614] dark:text-[#e1e8e4] text-right">
                      <AnimatedNumber
                        value={calc.triggerPrice}
                        formatter={formatBrl}
                      />
                      /L
                    </dd>
                  </div>
                </dl>

                {/* Subtle navigation cue to edit parameters */}
                <div className="mt-5 pt-4 border-t border-[#eff2f0] dark:border-[#1f2623] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#68736d] dark:text-[#84928a]">
                    Precisa ajustar P0, peso ou tarifas?
                  </span>
                  <button
                    type="button"
                    onClick={onNavigateToContracts}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#167a45] rounded"
                  >
                    <span>Editar contrato</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
