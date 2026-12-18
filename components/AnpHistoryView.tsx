'use client';

import { useMemo, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from 'motion/react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import {
  AnpScopeData,
  AnpScopeKey,
  Contract,
  ContractAnpWindowMode,
  DATA_ANP,
  TariffComputation,
  formatAnpPeriodRange,
  formatBrl,
  formatContractVigency,
  formatDec,
  formatIsoDateBr,
  formatPointMonthYear,
  formatSignedBrl,
  formatSignedPct,
  getContractAnpSeries,
  isContractVigenciaAtiva,
} from '@/lib/contracts-data';
import {
  FILTER_SPRING_TRANSITION,
  cardRevealVariants,
  chartSwapVariants,
  getTableRowTransition,
  headerRevealVariants,
  labelSwapVariants,
  tabContainerVariants,
  tableRowAnimate,
  tableRowExit,
  tableRowInitial,
} from '@/lib/motion-presets';
import { AnimatedNumber } from './AnimatedNumber';
import { AnpCurveChart } from './AnpCurveChart';
import { AnpRegionalComparisonChart } from './AnpRegionalComparisonChart';
import { AnpMomVariationChart } from './AnpMomVariationChart';

interface AnpHistoryViewProps {
  contract: Contract;
  anp: AnpScopeData;
  calc: TariffComputation;
  anpScopes?: Record<AnpScopeKey, AnpScopeData>;
  onChangeScope?: (nextScope: AnpScopeKey) => void;
}

export function AnpHistoryView({
  contract,
  anp,
  calc,
  anpScopes,
  onChangeScope,
}: AnpHistoryViewProps) {
  const scopes = anpScopes ?? DATA_ANP;
  const prefersReduced = useReducedMotion();
  const [onlyTriggers, setOnlyTriggers] = useState(false);
  const [windowMode, setWindowMode] =
    useState<ContractAnpWindowMode>('vigencia');
  const [searchQuery, setSearchQuery] = useState('');

  const vigenciaAtiva = isContractVigenciaAtiva(contract);
  const formattedVigency = formatContractVigency(contract);
  const vigStartBr = formatIsoDateBr(contract.vigStart);
  const vigEndBr = formatIsoDateBr(contract.vigEnd);

  const rawScopeData = scopes[anp.key];

  // Check if contract has an earlier P0 date before vigStart
  const vigenciaProbe = useMemo(
    () => getContractAnpSeries(rawScopeData, contract, 'vigencia'),
    [rawScopeData, contract]
  );

  const isRestricted = Boolean(contract.isRestricted);
  const effectiveWindowMode: ContractAnpWindowMode = isRestricted
    ? 'all'
    : windowMode === 'from_p0' && !vigenciaProbe.hasEarlierP0
      ? 'vigencia'
      : windowMode;

  const activeSeries = useMemo(
    () => getContractAnpSeries(rawScopeData, contract, effectiveWindowMode),
    [rawScopeData, contract, effectiveWindowMode]
  );

  const tlSeries = useMemo(
    () => getContractAnpSeries(scopes.TL, contract, effectiveWindowMode),
    [scopes.TL, contract, effectiveWindowMode]
  );

  const msSeries = useMemo(
    () => getContractAnpSeries(scopes.MS, contract, effectiveWindowMode),
    [scopes.MS, contract, effectiveWindowMode]
  );

  const triggeredMonthYms = useMemo(() => {
    if (isRestricted) return [];
    return activeSeries.points
      .filter((item) => {
        const pct = ((item.p - contract.p0) / Math.max(0.01, contract.p0)) * 100;
        return pct >= calc.thPct;
      })
      .map((item) => item.ym);
  }, [activeSeries.points, contract.p0, calc.thPct, isRestricted]);

  const triggeredPoints = useMemo(() => {
    return activeSeries.points.filter((item) =>
      triggeredMonthYms.includes(item.ym)
    );
  }, [activeSeries.points, triggeredMonthYms]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeSeries.points
      .slice()
      .reverse()
      .filter((item) => {
        if (!isRestricted) {
          const pct = ((item.p - contract.p0) / Math.max(0.01, contract.p0)) * 100;
          const over = pct >= calc.thPct;
          if (onlyTriggers && !over) return false;
        }
        if (q) {
          const hay = `${item.m}/${item.year} ${item.shortLabel} ${item.fullMonth}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [activeSeries.points, contract.p0, calc.thPct, onlyTriggers, searchQuery, isRestricted]);

  const triggeredCount = triggeredMonthYms.length;
  const activeAllowedMonths = onlyTriggers ? triggeredMonthYms : null;

  // Regional latest spread computed strictly on the last point of the contract window
  const latestRegionalSpread = useMemo(() => {
    const lastTl = tlSeries.latestPoint;
    const lastMs = msSeries.latestPoint;
    if (!lastTl || !lastMs) {
      return null;
    }
    return {
      monthLabel: formatPointMonthYear(lastTl),
      diff: Number((lastTl.p - lastMs.p).toFixed(2)),
    };
  }, [tlSeries.latestPoint, msSeries.latestPoint]);

  // Latest MoM variation computed strictly on the last point of the contract window
  const latestMomSummary = useMemo(() => {
    const tlList = tlSeries.points;
    const msList = msSeries.points;
    if (tlList.length === 0) return null;

    const lastIdx = tlList.length - 1;
    const tlCurr = tlList[lastIdx];
    const tlPrev =
      lastIdx > 0 ? tlList[lastIdx - 1] : tlSeries.prevPointBeforeWindow;
    const msCurr = msList[lastIdx];
    const msPrev =
      lastIdx > 0 ? msList[lastIdx - 1] : msSeries.prevPointBeforeWindow;

    if (!tlCurr || !tlPrev || !msCurr || !msPrev) return null;

    return {
      monthLabel: formatPointMonthYear(tlCurr),
      prevLabel: formatPointMonthYear(tlPrev),
      tlPct: tlPrev.p > 0 ? ((tlCurr.p - tlPrev.p) / tlPrev.p) * 100 : 0,
      msPct: msPrev.p > 0 ? ((msCurr.p - msPrev.p) / msPrev.p) * 100 : 0,
    };
  }, [tlSeries, msSeries]);

  // MoM date range label reflecting exact contract window (or filtered trigger months)
  const momPeriodBadge = useMemo(() => {
    if (onlyTriggers) {
      return triggeredPoints.length > 0
        ? `${formatAnpPeriodRange(triggeredPoints)} (gatilho)`
        : 'Sem meses com gatilho';
    }
    const eligible = tlSeries.points.filter(
      (_, idx) => idx > 0 || tlSeries.prevPointBeforeWindow !== null
    );
    return formatAnpPeriodRange(eligible);
  }, [onlyTriggers, triggeredPoints, tlSeries]);

  const windowOptions: { key: ContractAnpWindowMode; label: string }[] = [
    { key: 'vigencia', label: 'Vigência' },
    ...(vigenciaProbe.hasEarlierP0
      ? [{ key: 'from_p0' as const, label: 'Desde P0' }]
      : []),
    { key: 'all', label: 'Série completa' },
  ];

  const scopeOptions: { key: AnpScopeKey; label: string }[] = [
    { key: 'TL', label: 'Três Lagoas' },
    { key: 'MS', label: 'MS Estado' },
  ];

  const windowCaption =
    effectiveWindowMode === 'vigencia'
      ? 'Recorte exato da vigência'
      : effectiveWindowMode === 'from_p0'
        ? `Desde a data-base P0 (${contract.p0Date})`
        : `Arquivo completo (${activeSeries.archiveRangeLabel})`;

  const curveTransitionKey = `${contract.id}-${anp.key}-${effectiveWindowMode}-${onlyTriggers}`;
  const periodTransitionKey = `${contract.id}-${effectiveWindowMode}-${onlyTriggers}`;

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
        className="space-y-4 pb-5 border-b border-[#eaeeec] dark:border-[#1f2623]"
      >
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="font-[family-name:var(--font-display)] text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-[#111614] dark:text-[#f1f5f3] [text-wrap:balance]">
                Série histórica oficial da ANP
              </h1>
              {!vigenciaAtiva && (
                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#b45309] dark:text-[#f59e0b]">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Contrato fora de vigência</span>
                </span>
              )}
            </div>
            <p className="text-[14px] leading-[21px] text-[#56615b] dark:text-[#93a098]">
              Evolução do preço médio de revenda do Diesel S-10 em{' '}
              <span className="font-medium text-[#111614] dark:text-[#e6ece9]">
                {anp.shortLabel}
              </span>{' '}
              alinhada às datas de{' '}
              <span className="font-medium text-[#111614] dark:text-[#e6ece9]">
                {contract.shortCode}
              </span>{' '}
              (
              <AnimatedNumber
                value={triggeredCount}
                formatter={(v) => String(Math.round(v))}
                className="font-medium text-[#111614] dark:text-[#e6ece9]"
              />{' '}
              de{' '}
              <AnimatedNumber
                value={activeSeries.points.length}
                formatter={(v) => String(Math.round(v))}
                className="font-medium text-[#111614] dark:text-[#e6ece9]"
              />{' '}
              competências acima do gatilho em {activeSeries.periodLabel}).
            </p>
          </div>

          <LayoutGroup id="anp-filter-controls">
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* ANP Market Scope Switcher (synced with Topbar) */}
              {onChangeScope && (
                <div
                  className="inline-flex items-center p-1 rounded-lg bg-[#eaeeec] dark:bg-[#18201c]"
                  role="group"
                  aria-label="Praça ANP"
                >
                  {scopeOptions.map((opt) => {
                    const active = anp.key === opt.key;
                    return (
                      <motion.button
                        key={opt.key}
                        type="button"
                        aria-pressed={active}
                        whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                        onClick={() => onChangeScope(opt.key)}
                        className={`relative h-7 px-2.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'text-[#111614] dark:text-[#f1f5f3]'
                            : 'text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="anpViewScopeIndicator"
                            transition={
                              prefersReduced
                                ? { duration: 0.01 }
                                : FILTER_SPRING_TRANSITION
                            }
                            className="absolute inset-0 rounded-md bg-white dark:bg-[#242e29] shadow-xs"
                          />
                        )}
                        <MapPin
                          className={`relative z-10 w-3 h-3 shrink-0 transition-colors ${
                            active
                              ? 'text-[#167a45] dark:text-[#22a861]'
                              : 'text-[#7c8882] dark:text-[#6f7d76]'
                          }`}
                        />
                        <span className="relative z-10">{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>
              )}

              {/* Contract Period Window Segmented Control */}
              <div
                className="inline-flex p-1 rounded-lg bg-[#eaeeec] dark:bg-[#18201c]"
                role="group"
                aria-label="Janela temporal dos gráficos"
              >
                {windowOptions.map((opt) => {
                  const active = effectiveWindowMode === opt.key;
                  return (
                    <motion.button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                      onClick={() => setWindowMode(opt.key)}
                      className={`relative h-7 px-2.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'text-[#111614] dark:text-[#f1f5f3]'
                          : 'text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="anpWindowIndicator"
                          transition={
                            prefersReduced
                              ? { duration: 0.01 }
                              : FILTER_SPRING_TRANSITION
                          }
                          className="absolute inset-0 rounded-md bg-white dark:bg-[#242e29] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </motion.button>
                  );
                })}
              </div>

              {/* Trigger Filter Segmented Control */}
              <div
                className="inline-flex p-1 rounded-lg bg-[#eaeeec] dark:bg-[#18201c]"
                role="group"
                aria-label="Filtro de competências"
              >
                {[
                  { key: false, label: `Todos (${activeSeries.points.length})` },
                  { key: true, label: `Com gatilho (${triggeredCount})` },
                ].map((opt) => {
                  const active = onlyTriggers === opt.key;
                  return (
                    <motion.button
                      key={String(opt.key)}
                      type="button"
                      aria-pressed={active}
                      whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                      onClick={() => setOnlyTriggers(opt.key)}
                      className={`relative h-7 px-2.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 tabular-nums-strict transition-colors cursor-pointer ${
                        active
                          ? 'text-[#111614] dark:text-[#f1f5f3]'
                          : 'text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="anpFilterIndicator"
                          transition={
                            prefersReduced
                              ? { duration: 0.01 }
                              : FILTER_SPRING_TRANSITION
                          }
                          className="absolute inset-0 rounded-md bg-white dark:bg-[#242e29] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </LayoutGroup>
        </div>

        {/* Crisp Contract Date & Vigency Alignment Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-lg border border-[#e6ebe8] dark:border-[#202824] bg-[#f8faf9] dark:bg-[#151c19] px-3.5 py-2.5 min-w-0">
            <div className="text-[11px] font-medium text-[#68736d] dark:text-[#84928a]">
              Vigência do contrato
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-medium text-[#111614] dark:text-[#f1f5f3] tabular-nums-strict truncate">
              <CalendarRange className="w-3.5 h-3.5 text-[#167a45] dark:text-[#22a861] shrink-0" />
              <span className="truncate">{formattedVigency}</span>
            </div>
          </div>

          <div className="rounded-lg border border-[#e6ebe8] dark:border-[#202824] bg-[#f8faf9] dark:bg-[#151c19] px-3.5 py-2.5 min-w-0">
            <div className="text-[11px] font-medium text-[#68736d] dark:text-[#84928a]">
              Situação / Praça ativa
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-medium truncate">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  vigenciaAtiva
                    ? 'bg-[#167a45] dark:bg-[#22a861]'
                    : 'bg-[#d97706] dark:bg-[#f59e0b]'
                }`}
              />
              <span
                className={
                  vigenciaAtiva
                    ? 'text-[#167a45] dark:text-[#22a861]'
                    : 'text-[#b45309] dark:text-[#f59e0b]'
                }
              >
                {vigenciaAtiva ? 'Em vigência' : 'Fora de vigência'}
              </span>
              <span className="text-[#9aa59f] dark:text-[#4a5751]">·</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={anp.key}
                  variants={prefersReduced ? undefined : labelSwapVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="text-[#111614] dark:text-[#f1f5f3] truncate"
                >
                  {anp.shortLabel}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          <div className="rounded-lg border border-[#e6ebe8] dark:border-[#202824] bg-[#f8faf9] dark:bg-[#151c19] px-3.5 py-2.5 min-w-0 tabular-nums-strict">
            <div className="text-[11px] font-medium text-[#68736d] dark:text-[#84928a]">
              Data-base P0 / Gatilho
            </div>
            <div className="mt-0.5 text-[12.5px] font-mono font-medium text-[#111614] dark:text-[#f1f5f3] truncate">
              {isRestricted
                ? 'Travado · Perfil Auditor'
                : `${contract.p0Date} · ${formatBrl(contract.p0)} → ${formatBrl(calc.triggerPrice)}`}
            </div>
          </div>

          <div className="rounded-lg border border-[#e6ebe8] dark:border-[#202824] bg-[#f8faf9] dark:bg-[#151c19] px-3.5 py-2.5 min-w-0 tabular-nums-strict">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`caption-${effectiveWindowMode}`}
                variants={prefersReduced ? undefined : labelSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="text-[11px] font-medium text-[#68736d] dark:text-[#84928a] truncate"
              >
                {windowCaption}
              </motion.div>
            </AnimatePresence>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`period-${activeSeries.periodLabel}-${activeSeries.points.length}`}
                variants={prefersReduced ? undefined : labelSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="mt-0.5 text-[12.5px] font-mono font-medium text-[#111614] dark:text-[#f1f5f3] truncate"
              >
                {activeSeries.periodLabel} (
                <AnimatedNumber
                  value={activeSeries.points.length}
                  formatter={(v) => String(Math.round(v))}
                />{' '}
                {activeSeries.points.length === 1 ? 'mês' : 'meses'})
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* Interactive ANP Price Curve Card */}
      <motion.div
        variants={cardRevealVariants}
        className="rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={`curve-title-${anp.key}-${activeSeries.periodLabel}`}
                variants={prefersReduced ? undefined : labelSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
              >
                Curva de preço Diesel S-10 · {anp.shortLabel} ({activeSeries.periodLabel})
              </motion.h2>
            </AnimatePresence>
            <AnimatePresence initial={false}>
              {onlyTriggers && (
                <motion.span
                  key="trigger-active-note"
                  variants={prefersReduced ? undefined : labelSwapVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="text-[12px] font-medium text-[#c4242a] dark:text-[#f05252] tabular-nums-strict"
                >
                  · Filtro ativo: {triggeredCount} de {activeSeries.points.length}{' '}
                  meses
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <span className="text-[12px] text-[#68736d] dark:text-[#84928a]">
            Linha verde: Média oficial ANP · Tracejada vermelha: Gatilho contratual
          </span>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={curveTransitionKey}
            variants={prefersReduced ? undefined : chartSwapVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <AnpCurveChart
              points={activeSeries.points}
              prevPointBeforeWindow={activeSeries.prevPointBeforeWindow}
              p0={contract.p0}
              thresholdPct={calc.thPct}
              triggerPrice={calc.triggerPrice}
              dieselWeight={contract.w}
              onlyTriggers={onlyTriggers}
              periodLabel={activeSeries.periodLabel}
              vigStartYm={activeSeries.vigStartYm}
              vigEndYm={activeSeries.vigEndYm}
              p0Ym={activeSeries.p0Ym}
              vigStartLabel={vigStartBr || undefined}
              vigEndLabel={vigEndBr || undefined}
              p0DateLabel={contract.p0Date}
              isVigenciaAtiva={vigenciaAtiva}
              onResetFilter={() => setOnlyTriggers(false)}
              onShowFullArchive={() => setWindowMode('all')}
            />
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Simultaneous Regional Comparison Grouped Bar Chart (Três Lagoas vs MS Estado) */}
      <motion.div
        variants={cardRevealVariants}
        className="rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-4">
          <div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={`reg-title-${tlSeries.periodLabel}`}
                variants={prefersReduced ? undefined : labelSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
              >
                Comparativo mensal entre praças · {tlSeries.periodLabel} (R$/L)
              </motion.h2>
            </AnimatePresence>
            <p className="text-[12px] text-[#68736d] dark:text-[#84928a] mt-0.5 tabular-nums-strict">
              {latestRegionalSpread ? (
                <>
                  Diferença no fechamento de {latestRegionalSpread.monthLabel}:{' '}
                  <AnimatedNumber
                    value={latestRegionalSpread.diff}
                    formatter={formatSignedBrl}
                  />
                  /L (Três Lagoas vs. MS Estado)
                </>
              ) : (
                'Sem coletas publicadas nesta janela de vigência'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#56615b] dark:text-[#93a098]">
            <button
              type="button"
              onClick={() => onChangeScope?.('TL')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer ${
                anp.key === 'TL'
                  ? 'text-[#111614] dark:text-[#f1f5f3] font-medium opacity-100'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-[2px] bg-[#167a45] dark:bg-[#22a861]"
              />
              <span>Três Lagoas ({scopes.TL.stationsCount} postos)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeScope?.('MS')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer ${
                anp.key === 'MS'
                  ? 'text-[#111614] dark:text-[#f1f5f3] font-medium opacity-100'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-[2px] bg-[#7c8c99] dark:bg-[#64748b]"
              />
              <span>MS Estado ({scopes.MS.stationsCount} postos)</span>
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`reg-${periodTransitionKey}`}
            variants={prefersReduced ? undefined : chartSwapVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <AnpRegionalComparisonChart
              tlPoints={tlSeries.points}
              msPoints={msSeries.points}
              prevTlPoint={tlSeries.prevPointBeforeWindow}
              prevMsPoint={msSeries.prevPointBeforeWindow}
              activeScope={anp.key}
              p0={contract.p0}
              triggerPrice={calc.triggerPrice}
              allowedMonths={activeAllowedMonths}
              periodLabel={tlSeries.periodLabel}
              onResetFilter={() => setOnlyTriggers(false)}
              onShowFullArchive={() => setWindowMode('all')}
            />
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Interactive Month-over-Month Percentage Variation Line Chart (Três Lagoas vs MS Estado) */}
      <motion.div
        variants={cardRevealVariants}
        className="rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
              Taxa de variação mensal do Diesel S-10 (mês a mês)
            </h2>
            <p className="text-[12px] text-[#68736d] dark:text-[#84928a] mt-0.5 tabular-nums-strict">
              {latestMomSummary ? (
                <>
                  Oscilação frente ao mês anterior · {latestMomSummary.monthLabel} (vs.{' '}
                  {latestMomSummary.prevLabel}): Três Lagoas{' '}
                  <AnimatedNumber
                    value={latestMomSummary.tlPct}
                    formatter={(v) => formatSignedPct(v, 2)}
                    className="font-mono font-medium text-[#167a45] dark:text-[#22a861]"
                  />{' '}
                  · MS Estado{' '}
                  <AnimatedNumber
                    value={latestMomSummary.msPct}
                    formatter={(v) => formatSignedPct(v, 2)}
                    className="font-mono font-medium text-[#111614] dark:text-[#e6ece9]"
                  />
                </>
              ) : (
                'Oscilação percentual frente ao mês anterior dentro do período contratual'
              )}
            </p>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={`mom-badge-${momPeriodBadge}`}
              variants={prefersReduced ? undefined : labelSwapVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="text-[12px] text-[#68736d] dark:text-[#84928a] whitespace-nowrap"
            >
              {momPeriodBadge}
            </motion.span>
          </AnimatePresence>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`mom-${periodTransitionKey}`}
            variants={prefersReduced ? undefined : chartSwapVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <AnpMomVariationChart
              tlPoints={tlSeries.points}
              msPoints={msSeries.points}
              prevTlPoint={tlSeries.prevPointBeforeWindow}
              prevMsPoint={msSeries.prevPointBeforeWindow}
              activeScope={anp.key}
              allowedMonths={activeAllowedMonths}
              periodLabel={tlSeries.periodLabel}
              onResetFilter={() => setOnlyTriggers(false)}
              onShowFullArchive={() => setWindowMode('all')}
            />
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Consolidated Monthly Table */}
      <motion.div
        variants={cardRevealVariants}
        className="rounded-xl border border-[#e3e8e5] dark:border-[#222a26] bg-white dark:bg-[#121715] p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={`tbl-title-${activeSeries.periodLabel}`}
                variants={prefersReduced ? undefined : labelSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="font-[family-name:var(--font-display)] text-[15.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]"
              >
                Coletas consolidadas por competência ({activeSeries.periodLabel})
              </motion.h2>
            </AnimatePresence>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={`tbl-src-${anp.key}-${anp.collectionDate}`}
                variants={prefersReduced ? undefined : labelSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="text-[12px] text-[#68736d] dark:text-[#84928a] mt-0.5"
              >
                {anp.sourceLabel} · Referência do fechamento {anp.collectionDate}
              </motion.p>
            </AnimatePresence>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#68736d] dark:text-[#84928a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar mês ou ano (ex: Jul)..."
              aria-label="Filtrar competência por mês ou ano"
              className="w-full h-8 pl-8 pr-7 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#171e1b] text-[12.5px] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#7a857f] focus:outline-2 focus:outline-[#167a45] focus:outline-offset-0"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68736d] hover:text-[#111614] dark:hover:text-[#f1f5f3] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[#e3e8e5] dark:border-[#222a26]">
                <th className="py-2.5 pr-3 text-left text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                  Competência
                </th>
                <th className="py-2.5 px-3 text-right text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                  Preço médio ANP
                </th>
                <th className="py-2.5 px-3 text-right text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                  Faixa Mín – Máx
                </th>
                <th className="py-2.5 px-3 text-right text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                  Base P0 do contrato
                </th>
                <th className="py-2.5 px-3 text-right text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                  Variação (ΔD)
                </th>
                <th className="py-2.5 pl-3 text-right text-[12px] font-medium text-[#68736d] dark:text-[#84928a] whitespace-nowrap">
                  Situação do gatilho
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff2f0] dark:divide-[#1b221f] text-[13.5px] tabular-nums-strict">
              <AnimatePresence mode="popLayout" initial={false}>
                {filteredRows.length > 0 ? (
                  filteredRows.map((row, idx) => {
                    const pct =
                      ((row.p - contract.p0) / Math.max(0.01, contract.p0)) * 100;
                    const over = pct >= calc.thPct;
                    const inVigencia =
                      (!activeSeries.vigStartYm ||
                        row.ym >= activeSeries.vigStartYm) &&
                      (!activeSeries.vigEndYm ||
                        row.ym <= activeSeries.vigEndYm);

                    return (
                      <motion.tr
                        key={row.ym}
                        layout={prefersReduced ? false : 'position'}
                        initial={prefersReduced ? false : tableRowInitial}
                        animate={tableRowAnimate}
                        exit={prefersReduced ? { opacity: 0 } : tableRowExit}
                        transition={getTableRowTransition(idx, 0.03)}
                        className="hover:bg-[#f9fbfa] dark:hover:bg-[#161d1a] transition-colors"
                      >
                        <td className="py-3 pr-3 font-medium text-[#111614] dark:text-[#f1f5f3] whitespace-nowrap">
                          <span>{formatPointMonthYear(row)}</span>
                          {!inVigencia && (
                            <span className="ml-2 text-[11px] font-normal text-[#b45309] dark:text-[#f59e0b]">
                              (pré/pós-vigência)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-[#111614] dark:text-[#f1f5f3] whitespace-nowrap">
                          <AnimatedNumber value={row.p} formatter={formatBrl} />
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-[#56615b] dark:text-[#93a098] whitespace-nowrap">
                          <AnimatedNumber value={row.min} formatter={formatDec} /> –{' '}
                          <AnimatedNumber value={row.max} formatter={formatDec} />
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-[#56615b] dark:text-[#93a098] whitespace-nowrap">
                          {isRestricted ? (
                            'R$ •••,••'
                          ) : (
                            <AnimatedNumber
                              value={contract.p0}
                              formatter={formatBrl}
                            />
                          )}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono whitespace-nowrap ${
                            !isRestricted && over
                              ? 'text-[#c4242a] dark:text-[#f05252] font-medium'
                              : 'text-[#111614] dark:text-[#e1e8e4]'
                          }`}
                        >
                          {isRestricted ? (
                            '••,••%'
                          ) : (
                            <AnimatedNumber
                              value={pct}
                              formatter={(v) => formatSignedPct(v, 2)}
                            />
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          {isRestricted ? (
                            <span className="text-[12px] font-medium text-[#b45309] dark:text-[#f59e0b]">
                              Travado (Auditor)
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center justify-end gap-1.5 text-[12.5px] font-medium ${
                                over
                                  ? 'text-[#c4242a] dark:text-[#f05252]'
                                  : 'text-[#167a45] dark:text-[#22a861]'
                              }`}
                            >
                              {over ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {over ? 'Gatilho atingido' : 'Dentro do limiar'}
                              </span>
                            </span>
                          )}
                        </td>
                      </motion.tr>
                    );
                  })
                ) : (
                  <motion.tr
                    key="empty-anp-row"
                    initial={prefersReduced ? false : tableRowInitial}
                    animate={tableRowAnimate}
                    exit={prefersReduced ? { opacity: 0 } : tableRowExit}
                    transition={getTableRowTransition(0, 0.02)}
                  >
                    <td
                      colSpan={6}
                      className="py-10 text-center text-[13.5px] text-[#56615b] dark:text-[#93a098]"
                    >
                      {activeSeries.points.length === 0 ? (
                        <>
                          <p>
                            Não há boletins ANP publicados para o período de vigência{' '}
                            {formattedVigency}.
                          </p>
                          <button
                            type="button"
                            onClick={() => setWindowMode('all')}
                            className="mt-2.5 text-[13px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer"
                          >
                            Visualizar série completa ANP
                          </button>
                        </>
                      ) : (
                        <>
                          <p>
                            Nenhuma competência corresponde aos filtros atuais neste
                            período contratual.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setOnlyTriggers(false);
                              setSearchQuery('');
                            }}
                            className="mt-2.5 text-[13px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer"
                          >
                            Exibir todos os meses do período
                          </button>
                        </>
                      )}
                    </td>
                  </motion.tr>
                )}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      </motion.div>
    </motion.div>
  );
}
