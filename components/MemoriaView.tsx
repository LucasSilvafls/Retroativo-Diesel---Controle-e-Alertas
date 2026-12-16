'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Printer,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  AnpScopeData,
  Contract,
  TariffComputation,
  formatAnpPeriodRange,
  formatBrl,
  formatContractVigency,
  formatDec,
  formatInt,
  formatIsoDateBr,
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
  const isVigenciaAtiva = isContractVigenciaAtiva(contract);
  const startDateBr = formatIsoDateBr(contract.vigStart);
  const endDateBr = formatIsoDateBr(contract.vigEnd);

  return (
    <motion.div
      variants={tabContainerVariants}
      initial={prefersReduced ? false : 'hidden'}
      animate="visible"
      className="space-y-6"
    >
      {/* Sheet Header — Clean Stripe/Ramp hierarchy, no Homologation CTA */}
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
            {calc.trig ? (
              <>
                O diesel S-10 acumulou{' '}
                <AnimatedNumber
                  value={calc.grossPct}
                  formatter={(v) => formatSignedPct(v, 2)}
                  className="font-medium text-[#111614] dark:text-[#e6ece9]"
                />{' '}
                frente à base contratual (limiar de +
                <AnimatedNumber
                  value={calc.thPct}
                  formatter={(v) => `${formatDec(v, 1)}%`}
                />
                ), indicando reajuste previsto de{' '}
                <AnimatedNumber
                  value={calc.netPct}
                  formatter={(v) => formatSignedPct(v, 2)}
                  className="font-medium text-[#167a45] dark:text-[#22a861]"
                />{' '}
                nas tarifas por km.
              </>
            ) : (
              <>
                A variação atual de{' '}
                <AnimatedNumber
                  value={calc.grossPct}
                  formatter={(v) => formatSignedPct(v, 2)}
                  className="font-medium text-[#111614] dark:text-[#e6ece9]"
                />{' '}
                permanece abaixo do limiar contratual de +
                <AnimatedNumber
                  value={calc.thPct}
                  formatter={(v) => `${formatDec(v, 1)}%`}
                />
                , com folga de{' '}
                <AnimatedNumber
                  value={Math.abs(calc.marginPp)}
                  formatter={(v) => formatDec(v, 2)}
                />{' '}
                p.p. até o disparo.
              </>
            )}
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

      {/* Executive Highlight KPI Cards: Variação Acumulada do Reajuste & Impacto Projetado na Frota */}
      <motion.div
        variants={cardGridVariants}
        className="grid grid-cols-1 lg:grid-cols-2 gap-4"
      >
        {/* Highlight Card 1: Variação Percentual Acumulada do Reajuste */}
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
                <TrendingUp className="w-4 h-4 text-[#167a45] dark:text-[#22a861] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110" />
                <span>Variação acumulada do reajuste</span>
              </div>
              <span className="font-mono text-[12px] text-[#56615b] dark:text-[#89968f] tabular-nums-strict whitespace-nowrap">
                Fator{' '}
                <AnimatedNumber
                  value={calc.mult}
                  formatter={(v) => `×${formatDec(v, 4)}`}
                />
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-[34px] leading-[38px] font-semibold tracking-[-0.03em] text-[#167a45] dark:text-[#22a861] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
                <AnimatedNumber
                  value={calc.netPct}
                  formatter={(v) => formatSignedPct(v, 2)}
                />
              </div>
              <span className="text-[12.5px] text-[#56615b] dark:text-[#93a098] tabular-nums-strict">
                Peso contratual:{' '}
                <AnimatedNumber
                  value={contract.w * 100}
                  formatter={(v) => `${formatDec(v, 2)}%`}
                />
              </span>
            </div>

            {/* Clean linear threshold gauge */}
            <div className="mt-3.5">
              <div className="h-1.5 w-full rounded-full bg-[#e3e8e5] dark:bg-[#222b27] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{
                    scaleX: Math.min(
                      1,
                      Math.max(0.03, Math.abs(calc.grossPct) / Math.max(calc.thPct * 2.5, 25))
                    ),
                  }}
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
              <div className="text-[#68736d] dark:text-[#84928a]">
                Diesel acumulado (ΔD)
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
            <div className="text-right">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={calc.trig ? 'excess-label' : 'margin-label'}
                  initial={prefersReduced ? false : { opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_SMOOTH }}
                  className="text-[#68736d] dark:text-[#84928a]"
                >
                  {calc.trig ? 'Excedente ao gatilho' : 'Folga até o gatilho'}
                </motion.div>
              </AnimatePresence>
              <div className="mt-0.5 font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                {calc.trig ? '+' : ''}
                <AnimatedNumber
                  value={Math.abs(calc.marginPp)}
                  formatter={(v) => formatDec(v, 2)}
                />{' '}
                p.p.
              </div>
            </div>
          </div>
        </motion.div>

        {/* Highlight Card 2: Impacto Projetado na Frota */}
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
                <Truck className="w-4 h-4 text-[#167a45] dark:text-[#22a861] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110" />
                <span>Impacto projetado na frota</span>
              </div>
              <span className="font-mono text-[12px] text-[#56615b] dark:text-[#89968f] tabular-nums-strict whitespace-nowrap">
                <AnimatedNumber value={calc.fleetCount} formatter={formatInt} />{' '}
                conjuntos ·{' '}
                <AnimatedNumber
                  value={calc.fleetTotalKm}
                  formatter={formatInt}
                />{' '}
                km/mês
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-1.5">
              <div className="text-[34px] leading-[38px] font-semibold tracking-[-0.03em] text-[#111614] dark:text-[#f1f5f3] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
                <AnimatedNumber
                  value={calc.fleetMonthlyImpact}
                  formatter={formatSignedBrl}
                />
              </div>
              <span className="text-[13px] font-normal text-[#68736d] dark:text-[#84928a]">
                /mês
              </span>
            </div>

            <div className="mt-1.5 text-[12.5px] text-[#56615b] dark:text-[#93a098] tabular-nums-strict">
              Projeção em 12 meses:{' '}
              <span className="font-mono font-semibold text-[#111614] dark:text-[#e6ece9]">
                <AnimatedNumber
                  value={calc.fleetAnnualImpact}
                  formatter={formatSignedBrl}
                />
              </span>{' '}
              · Média{' '}
              <span className="font-mono text-[#167a45] dark:text-[#22a861]">
                <AnimatedNumber
                  value={calc.fleetAvgDeltaPerKm}
                  formatter={formatSignedBrl}
                />
                /km
              </span>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#e5eae7] dark:border-[#212a26] grid grid-cols-2 gap-4 text-[12.5px] tabular-nums-strict">
            <div>
              <div className="text-[#68736d] dark:text-[#84928a]">
                Prancha ({formatInt(calc.kmPrancha)} km/mês)
              </div>
              <div className="mt-0.5 font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                <AnimatedNumber
                  value={calc.fleetPranchaMonthly}
                  formatter={formatSignedBrl}
                />
              </div>
            </div>
            <div className="text-right">
              <div className="text-[#68736d] dark:text-[#84928a]">
                Plataforma ({formatInt(calc.kmPlat)} km/mês)
              </div>
              <div className="mt-0.5 font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                <AnimatedNumber
                  value={calc.fleetPlatMonthly}
                  formatter={formatSignedBrl}
                />
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>

      {/* 4-Col Operational KPI Cards — Tactile hover scale + progressive animated tabular figures */}
      <motion.div
        variants={cardGridVariants}
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
      >
        {/* KPI 1 */}
        <motion.div
          variants={kpiCellVariants}
          whileHover={prefersReduced ? undefined : metricKpiHover}
          whileTap={prefersReduced ? undefined : metricKpiTap}
          className="group relative overflow-hidden rounded-xl border border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139] bg-white dark:bg-[#121715] p-5 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
          />
          <div className="text-[12.5px] font-medium text-[#56615b] dark:text-[#93a098]">
            Preço Atual do Diesel (ANP)
          </div>
          <div className="mt-2 flex items-baseline gap-1 text-[28px] leading-[32px] font-medium tracking-[-0.025em] text-[#111614] dark:text-[#f1f5f3] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
            <AnimatedNumber value={anp.p1} formatter={formatBrl} />
            <span className="text-[13px] font-normal text-[#68736d] dark:text-[#84928a]">
              /L
            </span>
          </div>
          <div className="mt-2 text-[12px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
            Base contratual:{' '}
            <AnimatedNumber value={contract.p0} formatter={formatBrl} />
            /L · {contract.p0Date}
          </div>
        </motion.div>

        {/* KPI 2 */}
        <motion.div
          variants={kpiCellVariants}
          whileHover={prefersReduced ? undefined : metricKpiHover}
          whileTap={prefersReduced ? undefined : metricKpiTap}
          className="group relative overflow-hidden rounded-xl border border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139] bg-white dark:bg-[#121715] p-5 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out ${
              calc.trig
                ? 'bg-[#c4242a] dark:bg-[#f05252]'
                : 'bg-[#167a45] dark:bg-[#22a861]'
            }`}
          />
          <div className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-[#56615b] dark:text-[#93a098]">
            <span>Variação do Diesel</span>
            <span className="font-mono text-[11.5px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
              Gatilho ≥{' '}
              <AnimatedNumber
                value={calc.thPct}
                formatter={(v) => `${formatDec(v, 1)}%`}
              />
            </span>
          </div>
          <div
            className={`mt-2 text-[28px] leading-[32px] font-medium tracking-[-0.025em] origin-left transition-all duration-200 ease-out group-hover:translate-x-[1px] ${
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
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={calc.trig ? 'kpi2-over' : 'kpi2-under'}
              initial={prefersReduced ? false : { opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
              transition={{ duration: 0.18, ease: EASE_OUT_SMOOTH }}
              className="mt-2 text-[12px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict"
            >
              {calc.trig ? (
                <>
                  Acima do gatilho em +
                  <AnimatedNumber
                    value={calc.marginPp}
                    formatter={(v) => formatDec(v, 2)}
                  />{' '}
                  p.p.
                </>
              ) : (
                <>
                  Folga de{' '}
                  <AnimatedNumber
                    value={Math.abs(calc.marginPp)}
                    formatter={(v) => formatDec(v, 2)}
                  />{' '}
                  p.p. até o disparo
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>

        {/* KPI 3 */}
        <motion.div
          variants={kpiCellVariants}
          whileHover={prefersReduced ? undefined : metricKpiHover}
          whileTap={prefersReduced ? undefined : metricKpiTap}
          className="group relative overflow-hidden rounded-xl border border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139] bg-white dark:bg-[#121715] p-5 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
          />
          <div className="text-[12.5px] font-medium text-[#56615b] dark:text-[#93a098]">
            Reajuste Previsto na Tarifa
          </div>
          <div className="mt-2 text-[28px] leading-[32px] font-medium tracking-[-0.025em] text-[#167a45] dark:text-[#22a861] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
            <AnimatedNumber
              value={calc.netPct}
              formatter={(v) => formatSignedPct(v, 2)}
            />
          </div>
          <div className="mt-2 text-[12px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
            Peso do diesel:{' '}
            <AnimatedNumber
              value={contract.w * 100}
              formatter={(v) => `${formatDec(v, 2)}%`}
            />{' '}
            · Fator{' '}
            <AnimatedNumber
              value={calc.mult}
              formatter={(v) => formatDec(v, 4)}
            />
          </div>
        </motion.div>

        {/* KPI 4 */}
        <motion.div
          variants={kpiCellVariants}
          whileHover={prefersReduced ? undefined : metricKpiHover}
          whileTap={prefersReduced ? undefined : metricKpiTap}
          className="group relative overflow-hidden rounded-xl border border-[#e3e8e5] dark:border-[#222a26] hover:border-[#bdd0c5] dark:hover:border-[#314139] bg-white dark:bg-[#121715] p-5 min-w-0 shadow-none hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/35 transition-[border-color,box-shadow,background-color] duration-200 cursor-default will-change-transform"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out bg-[#167a45] dark:bg-[#22a861]"
          />
          <div className="text-[12.5px] font-medium text-[#56615b] dark:text-[#93a098]">
            Nova Tarifa Prancha
          </div>
          <div className="mt-2 flex items-baseline gap-1 text-[28px] leading-[32px] font-semibold tracking-[-0.025em] text-[#111614] dark:text-[#f1f5f3] origin-left transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
            <AnimatedNumber value={calc.rp} formatter={formatBrl} />
            <span className="text-[13px] font-normal text-[#68736d] dark:text-[#84928a]">
              /km
            </span>
          </div>
          <div className="mt-2 text-[12px] text-[#68736d] dark:text-[#84928a] tabular-nums-strict">
            Plataforma:{' '}
            <AnimatedNumber value={calc.rl} formatter={formatBrl} />
            /km (
            <AnimatedNumber value={calc.dl} formatter={formatSignedBrl} />)
          </div>
        </motion.div>
      </motion.div>

      {/* Main 12-Col Financial Grid */}
      <motion.div
        variants={cardGridVariants}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left: Formal Calculation Breakdown + Interactive Deviation Chart */}
        <motion.div
          variants={cardRevealVariants}
          className="lg:col-span-7 rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 min-w-0"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
              Demonstrativo formal de cálculo
            </h2>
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
                  transition={getTableRowTransition(0, 0.16)}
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
                  transition={getTableRowTransition(1, 0.16)}
                  className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                >
                  <td className="py-3 pr-3 text-[#111614] dark:text-[#e6ece9]">
                    Preço médio atual ANP (P1)
                  </td>
                  <td className="py-3 px-3 text-[#56615b] dark:text-[#93a098]">
                    {anp.sourceLabel}
                  </td>
                  <td className="py-3 pl-3 text-right font-mono text-[#111614] dark:text-[#f1f5f3]">
                    <AnimatedNumber value={anp.p1} formatter={formatBrl} />
                    /L
                  </td>
                </motion.tr>
                <motion.tr
                  initial={prefersReduced ? false : tableRowInitial}
                  animate={tableRowAnimate}
                  transition={getTableRowTransition(2, 0.16)}
                  className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                >
                  <td className="py-3 pr-3 text-[#111614] dark:text-[#e6ece9]">
                    Variação total do diesel (ΔD)
                  </td>
                  <td className="py-3 px-3 text-[#56615b] dark:text-[#93a098]">
                    (<AnimatedNumber value={anp.p1} formatter={formatBrl} /> −{' '}
                    <AnimatedNumber value={contract.p0} formatter={formatBrl} />) ÷{' '}
                    <AnimatedNumber value={contract.p0} formatter={formatBrl} />
                  </td>
                  <td
                    className={`py-3 pl-3 text-right font-mono font-medium ${
                      calc.trig
                        ? 'text-[#c4242a] dark:text-[#f05252]'
                        : 'text-[#111614] dark:text-[#f1f5f3]'
                    }`}
                  >
                    <AnimatedNumber
                      value={calc.grossPct}
                      formatter={(v) => formatSignedPct(v, 4)}
                    />
                  </td>
                </motion.tr>
                <motion.tr
                  initial={prefersReduced ? false : tableRowInitial}
                  animate={tableRowAnimate}
                  transition={getTableRowTransition(3, 0.16)}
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
                      value={calc.netPct}
                      formatter={(v) => formatSignedPct(v, 4)}
                    />
                  </td>
                </motion.tr>
                <motion.tr
                  initial={prefersReduced ? false : tableRowInitial}
                  animate={tableRowAnimate}
                  transition={getTableRowTransition(4, 0.16)}
                  className="border-t border-[#d8dfdb] dark:border-[#2a332f]"
                >
                  <td className="pt-3.5 pb-1 pr-3 font-semibold text-[#111614] dark:text-[#f1f5f3]">
                    Reajuste final estimado
                  </td>
                  <td className="pt-3.5 pb-1 px-3 text-[#56615b] dark:text-[#93a098]">
                    Fator multiplicador{' '}
                    <AnimatedNumber
                      value={calc.mult}
                      formatter={(v) => formatDec(v, 4)}
                    />
                  </td>
                  <td className="pt-3.5 pb-1 pl-3 text-right font-mono font-semibold text-[#167a45] dark:text-[#22a861]">
                    <AnimatedNumber
                      value={calc.netPct}
                      formatter={(v) => formatSignedPct(v, 2)}
                    />
                  </td>
                </motion.tr>
              </tbody>
            </table>
          </div>

          {/* Interactive Monthly Deviation Bar Chart */}
          <div className="mt-6 pt-5 border-t border-[#eff2f0] dark:border-[#1f2623]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <span className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
                Desvio mensal do diesel sobre a base ({formatAnpPeriodRange(anp.list)})
              </span>
              <span className="text-[12px] text-[#68736d] dark:text-[#84928a]">
                Verde: meses acima de +
                <AnimatedNumber
                  value={calc.thPct}
                  formatter={(v) => `${formatDec(v, 1)}%`}
                />{' '}
                · Passe o cursor para detalhes
              </span>
            </div>
            <MonthlyDeviationChart
              points={anp.list}
              p0={contract.p0}
              thresholdPct={calc.thPct}
              dieselWeight={contract.w}
            />
          </div>
        </motion.div>

        {/* Right: Tariff Application + Contract Metadata Summary */}
        <motion.div
          variants={cardRevealVariants}
          className="lg:col-span-5 rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6 min-w-0"
        >
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
              Aplicação nas tarifas por km
            </h2>
            <span className="font-mono text-[12px] font-medium text-[#167a45] dark:text-[#22a861] tabular-nums-strict">
              <AnimatedNumber
                value={calc.mult}
                formatter={(v) => `×${formatDec(v, 4)}`}
              />
            </span>
          </div>

          <div className="space-y-3">
            {/* Prancha Row */}
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.2, ease: EASE_OUT_SMOOTH }}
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
                  <AnimatedNumber value={calc.rp} formatter={formatBrl} />
                  <span className="text-[12.5px] font-normal text-[#68736d] dark:text-[#84928a]">
                    /km
                  </span>
                </div>
                <div className="text-[12px] font-mono font-medium text-[#167a45] dark:text-[#22a861] mt-0.5">
                  <AnimatedNumber value={calc.dp} formatter={formatSignedBrl} />
                  /km
                </div>
              </div>
            </motion.div>

            {/* Plataforma Row */}
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.26, ease: EASE_OUT_SMOOTH }}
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
                  <AnimatedNumber value={calc.rl} formatter={formatBrl} />
                  <span className="text-[12.5px] font-normal text-[#68736d] dark:text-[#84928a]">
                    /km
                  </span>
                </div>
                <div className="text-[12px] font-mono font-medium text-[#167a45] dark:text-[#22a861] mt-0.5">
                  <AnimatedNumber value={calc.dl} formatter={formatSignedBrl} />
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
              <dt className="text-[#56615b] dark:text-[#93a098]">Praça ANP ativa</dt>
              <dd className="text-[#111614] dark:text-[#e1e8e4] text-right">
                {anp.regionLabel}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[#56615b] dark:text-[#93a098]">Preço de gatilho</dt>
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
  );
}
