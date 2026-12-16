'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AnpMonthPoint,
  AnpScopeKey,
  formatBrl,
  formatDec,
  formatPointMonthYear,
  formatSignedBrl,
  formatSignedPct,
} from '@/lib/contracts-data';

interface AnpMomVariationChartProps {
  tlPoints: AnpMonthPoint[];
  msPoints: AnpMonthPoint[];
  prevTlPoint?: AnpMonthPoint | null;
  prevMsPoint?: AnpMonthPoint | null;
  activeScope?: AnpScopeKey;
  allowedMonths?: string[] | null;
  periodLabel?: string;
  onResetFilter?: () => void;
  onShowFullArchive?: () => void;
}

interface MomPoint {
  ym: string;
  year: number;
  m: string;
  shortLabel: string;
  prevLabel: string;
  fullMonth: string;
  tlPrice: number;
  tlPrev: number;
  tlDelta: number;
  tlMomPct: number;
  msPrice: number;
  msPrev: number;
  msDelta: number;
  msMomPct: number;
  spreadPp: number;
}

export function AnpMomVariationChart({
  tlPoints,
  msPoints,
  prevTlPoint = null,
  prevMsPoint = null,
  activeScope = 'TL',
  allowedMonths = null,
  periodLabel,
  onResetFilter,
  onShowFullArchive,
}: AnpMomVariationChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [focusedSeries, setFocusedSeries] = useState<'ALL' | 'TL' | 'MS'>('ALL');
  const prefersReduced = useReducedMotion();

  const W = 800;
  const H = 252;
  const pL = 54;
  const pR = 22;
  const pT = 26;
  const pB = 30;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const msByYm = new Map(msPoints.map((pt) => [pt.ym, pt]));

  const fullSeries: MomPoint[] = [];
  for (let i = 0; i < tlPoints.length; i++) {
    const tlCurr = tlPoints[i];
    const tlPrev = i > 0 ? tlPoints[i - 1] : prevTlPoint;
    if (!tlPrev) continue;

    const msCurr = msByYm.get(tlCurr.ym) ?? msPoints[i] ?? tlCurr;
    const msPrev =
      i > 0
        ? msByYm.get(tlPoints[i - 1].ym) ?? msPoints[i - 1] ?? tlPrev
        : prevMsPoint ?? tlPrev;

    const tlDelta = Number((tlCurr.p - tlPrev.p).toFixed(2));
    const msDelta = Number((msCurr.p - msPrev.p).toFixed(2));
    const tlMomPct = tlPrev.p > 0 ? ((tlCurr.p - tlPrev.p) / tlPrev.p) * 100 : 0;
    const msMomPct = msPrev.p > 0 ? ((msCurr.p - msPrev.p) / msPrev.p) * 100 : 0;

    fullSeries.push({
      ym: tlCurr.ym,
      year: tlCurr.year,
      m: tlCurr.m,
      shortLabel: tlCurr.shortLabel,
      prevLabel: formatPointMonthYear(tlPrev),
      fullMonth: tlCurr.fullMonth,
      tlPrice: tlCurr.p,
      tlPrev: tlPrev.p,
      tlDelta,
      tlMomPct,
      msPrice: msCurr.p,
      msPrev: msPrev.p,
      msDelta,
      msMomPct,
      spreadPp: tlMomPct - msMomPct,
    });
  }

  if (tlPoints.length === 0) {
    return (
      <div className="h-[252px] flex flex-col items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29]">
        <p className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
          Sem taxas mensais disponíveis na vigência selecionada
        </p>
        <p className="mt-1 text-[12px] text-[#56615b] dark:text-[#93a098]">
          Os boletins oficiais da ANP cobrem de Jan/2024 até Out/2026.
        </p>
        {onShowFullArchive && (
          <button
            type="button"
            onClick={onShowFullArchive}
            className="mt-3 text-[12.5px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer"
          >
            Visualizar série completa ANP
          </button>
        )}
      </div>
    );
  }

  const series =
    allowedMonths !== null
      ? fullSeries.filter((item) => allowedMonths.includes(item.ym))
      : fullSeries;

  if (series.length === 0) {
    return (
      <div className="h-[252px] flex flex-col items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29]">
        <p className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
          Nenhuma taxa mensal correspondente ao filtro de gatilho
        </p>
        <p className="mt-1 text-[12px] text-[#56615b] dark:text-[#93a098]">
          Reative a visualização completa para acompanhar todas as variações mês a mês
          {periodLabel ? ` de ${periodLabel}.` : ' do período.'}
        </p>
        {onResetFilter && (
          <button
            type="button"
            onClick={onResetFilter}
            className="mt-3 text-[12.5px] font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer"
          >
            Exibir todos os meses do período
          </button>
        )}
      </div>
    );
  }

  const spansMultipleYears =
    series.length > 1 && series[0].year !== series[series.length - 1].year;

  const allPcts = series.flatMap((d) => [d.tlMomPct, d.msMomPct]);
  const rawMin = allPcts.length > 0 ? Math.min(0, ...allPcts) : 0;
  const rawMax = allPcts.length > 0 ? Math.max(1, ...allPcts) : 6;

  const minY = rawMin < 0 ? Math.floor(rawMin - 0.5) : 0;
  const maxY = Math.ceil(rawMax + 0.6);
  const spanY = Math.max(1, maxY - minY);

  const yP = (v: number) => pT + ph - ((v - minY) / spanY) * ph;
  const xP = (i: number) =>
    series.length <= 1 ? pL + pw / 2 : pL + (i / (series.length - 1)) * pw;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, idx) =>
    Number((minY + (spanY * idx) / tickCount).toFixed(2))
  );

  const zeroY = yP(0);

  const avgTlPct =
    series.length > 0
      ? series.reduce((sum, item) => sum + item.tlMomPct, 0) / series.length
      : 0;
  const avgMsPct =
    series.length > 0
      ? series.reduce((sum, item) => sum + item.msMomPct, 0) / series.length
      : 0;
  const refAvgPct =
    focusedSeries === 'MS'
      ? avgMsPct
      : focusedSeries === 'TL'
        ? avgTlPct
        : activeScope === 'MS'
          ? avgMsPct
          : avgTlPct;
  const refAvgY = yP(refAvgPct);

  const tlPath =
    series.length > 1
      ? series
          .map(
            (d, i) =>
              `${i === 0 ? 'M' : 'L'} ${xP(i).toFixed(1)} ${yP(d.tlMomPct).toFixed(1)}`
          )
          .join(' ')
      : '';

  const msPath =
    series.length > 1
      ? series
          .map(
            (d, i) =>
              `${i === 0 ? 'M' : 'L'} ${xP(i).toFixed(1)} ${yP(d.msMomPct).toFixed(1)}`
          )
          .join(' ')
      : '';

  const tlAreaPath =
    series.length > 1
      ? `M ${xP(0).toFixed(1)} ${zeroY.toFixed(1)} ` +
        series
          .map((d, i) => `L ${xP(i).toFixed(1)} ${yP(d.tlMomPct).toFixed(1)}`)
          .join(' ') +
        ` L ${xP(series.length - 1).toFixed(1)} ${zeroY.toFixed(1)} Z`
      : '';

  const peakIdx = series.reduce(
    (best, curr, idx) =>
      Math.max(curr.tlMomPct, curr.msMomPct) >
      Math.max(series[best].tlMomPct, series[best].msMomPct)
        ? idx
        : best,
    0
  );

  const lastIdx = Math.max(0, series.length - 1);
  const safeActiveIndex =
    activeIndex !== null && activeIndex < series.length ? activeIndex : null;
  const activeItem = safeActiveIndex !== null ? series[safeActiveIndex] : null;
  const slotW = series.length <= 1 ? pw : pw / Math.max(1, series.length - 1);
  const minLabelSpacing = spansMultipleYears ? 48 : 34;
  const labelStride = Math.max(1, Math.ceil(minLabelSpacing / Math.max(1, slotW)));

  const visibleXLabelIndices = new Set<number>();
  let lastPlacedX = -Infinity;
  for (let i = 0; i < series.length; i++) {
    if (i === 0 || i % labelStride === 0) {
      const cx = xP(i);
      if (
        cx - lastPlacedX >= minLabelSpacing &&
        (i === lastIdx || xP(lastIdx) - cx >= minLabelSpacing)
      ) {
        visibleXLabelIndices.add(i);
        lastPlacedX = cx;
      }
    }
  }
  visibleXLabelIndices.add(lastIdx);

  // Collision-free geometry for Peak callout and Average label
  const peakItem = series[peakIdx];
  const peakText = peakItem
    ? `Pico ${spansMultipleYears ? peakItem.shortLabel : peakItem.m}: TL ${formatSignedPct(peakItem.tlMomPct, 1)} · MS ${formatSignedPct(peakItem.msMomPct, 1)}`
    : '';
  const peakBoxW = Math.ceil(peakText.length * 6.1 + 12);
  const peakBoxH = 17;
  const peakBoxX = peakItem
    ? Math.max(pL, Math.min(W - pR - peakBoxW, xP(peakIdx) - peakBoxW / 2))
    : pL;
  const peakTopY = peakItem
    ? Math.min(yP(peakItem.tlMomPct), yP(peakItem.msMomPct))
    : pT;
  const peakBoxY = Math.max(4, peakTopY - peakBoxH - 7);

  const avgText = `Média ${focusedSeries === 'MS' ? 'MS' : focusedSeries === 'TL' ? 'TL' : activeScope} ${formatSignedPct(refAvgPct, 2)}/mês`;
  const avgBoxW = Math.ceil(avgText.length * 6.1 + 12);
  const avgBoxH = 16;
  const avgCandidates = [
    { boxX: W - pR - avgBoxW - 2, boxY: refAvgY - avgBoxH - 4 },
    { boxX: W - pR - avgBoxW - 2, boxY: refAvgY + 4 },
    { boxX: pL + 4, boxY: refAvgY - avgBoxH - 4 },
    { boxX: pL + 4, boxY: refAvgY + 4 },
  ];
  let bestAvg = avgCandidates[0];
  let bestAvgScore = -Infinity;
  for (const cand of avgCandidates) {
    if (cand.boxY < pT + 2 || cand.boxY + avgBoxH > pT + ph - 2) continue;
    const overlapsPeak =
      peakItem &&
      cand.boxX < peakBoxX + peakBoxW + 6 &&
      cand.boxX + avgBoxW + 6 > peakBoxX &&
      cand.boxY < peakBoxY + peakBoxH + 4 &&
      cand.boxY + avgBoxH + 4 > peakBoxY;
    let minDist = overlapsPeak ? -500 : 180;
    if (!overlapsPeak) {
      for (let i = 0; i < series.length; i++) {
        const px = xP(i);
        if (px >= cand.boxX - 8 && px <= cand.boxX + avgBoxW + 8) {
          for (const py of [yP(series[i].tlMomPct), yP(series[i].msMomPct)]) {
            const dy =
              py < cand.boxY
                ? cand.boxY - py
                : py > cand.boxY + avgBoxH
                  ? py - (cand.boxY + avgBoxH)
                  : 0;
            if (dy < minDist) minDist = dy;
          }
        }
      }
    }
    if (minDist > bestAvgScore) {
      bestAvgScore = minDist;
      bestAvg = cand;
    }
  }

  const anchorPct =
    safeActiveIndex !== null
      ? series.length <= 1
        ? 50
        : (safeActiveIndex / (series.length - 1)) * 100
      : 0;
  const tooltipLeftPct =
    anchorPct > 54
      ? Math.max(2, anchorPct - 39)
      : Math.min(56, Math.max(3, anchorPct + 3));

  const activeCx = safeActiveIndex !== null ? xP(safeActiveIndex) : xP(lastIdx);
  const activeTlCy = activeItem
    ? yP(activeItem.tlMomPct)
    : yP(series[lastIdx]?.tlMomPct ?? 0);
  const activeMsCy = activeItem
    ? yP(activeItem.msMomPct)
    : yP(series[lastIdx]?.msMomPct ?? 0);

  const tlDimmed = focusedSeries === 'MS';
  const msDimmed = focusedSeries === 'TL';

  const toggleFocus = (target: 'TL' | 'MS') => {
    setFocusedSeries((prev) => (prev === target ? 'ALL' : target));
  };

  return (
    <div className="space-y-3">
      {/* Interactive Series Filter & Average Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums-strict">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleFocus('TL')}
            aria-pressed={focusedSeries === 'TL'}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border transition-all duration-150 cursor-pointer ${
              focusedSeries === 'TL'
                ? 'border-[#167a45] dark:border-[#22a861] bg-[#167a45]/[0.07] dark:bg-[#22a861]/[0.12] text-[#111614] dark:text-[#f1f5f3] font-medium'
                : tlDimmed
                  ? 'border-transparent text-[#8a948e] dark:text-[#637069] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                  : 'border-[#e3e8e5] dark:border-[#222a26] text-[#3b4540] dark:text-[#b7c4bd] hover:border-[#cbd3ce] dark:hover:border-[#34403a]'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-3 h-[2.5px] rounded-full bg-[#167a45] dark:bg-[#22a861]"
            />
            <span>Três Lagoas</span>
            <span className="font-mono text-[11px] text-[#68736d] dark:text-[#84928a]">
              méd. {formatSignedPct(avgTlPct, 2)}/mês
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleFocus('MS')}
            aria-pressed={focusedSeries === 'MS'}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border transition-all duration-150 cursor-pointer ${
              focusedSeries === 'MS'
                ? 'border-[#64748b] dark:border-[#94a3b8] bg-[#64748b]/[0.08] dark:bg-[#94a3b8]/[0.12] text-[#111614] dark:text-[#f1f5f3] font-medium'
                : msDimmed
                  ? 'border-transparent text-[#8a948e] dark:text-[#637069] hover:text-[#111614] dark:hover:text-[#f1f5f3]'
                  : 'border-[#e3e8e5] dark:border-[#222a26] text-[#3b4540] dark:text-[#b7c4bd] hover:border-[#cbd3ce] dark:hover:border-[#34403a]'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-3 h-[2.5px] rounded-full bg-[#64748b] dark:bg-[#94a3b8]"
            />
            <span>Mato Grosso do Sul</span>
            <span className="font-mono text-[11px] text-[#68736d] dark:text-[#84928a]">
              méd. {formatSignedPct(avgMsPct, 2)}/mês
            </span>
          </button>
        </div>

        <span className="text-[11.5px] text-[#68736d] dark:text-[#84928a]">
          Clique na praça para isolar · Passe o cursor para comparar
        </span>
      </div>

      {/* SVG Dual Line Chart */}
      <div
        className="relative select-none"
        onMouseLeave={() => setActiveIndex(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[252px] overflow-visible"
          role="img"
          aria-label={`Gráfico de linha comparando a taxa de variação percentual mês a mês do Diesel S-10 em Três Lagoas e Mato Grosso do Sul${periodLabel ? ` (${periodLabel})` : ''}`}
        >
          <defs>
            <linearGradient id="momTlGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#167a45" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#167a45" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid */}
          {yTicks.map((tick) => {
            const y = yP(tick);
            const isZero = Math.abs(tick) < 0.001;
            return (
              <g key={tick}>
                <line
                  x1={pL}
                  y1={y}
                  x2={W - pR}
                  y2={y}
                  className={
                    isZero
                      ? 'stroke-[#cfd7d2] dark:stroke-[#2f3934]'
                      : 'stroke-[#ecefeb] dark:stroke-[#1f2623]'
                  }
                  strokeWidth={isZero ? 1.25 : 1}
                />
                <text
                  x={pL - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#6c7570] dark:fill-[#7f8c85] font-mono text-[11px]"
                >
                  {tick > 0 ? '+' : ''}
                  {formatDec(tick, 1)}%
                </text>
              </g>
            );
          })}

          {/* Average Monthly Rate Reference Line (spring-glides when toggling praças) */}
          <motion.line
            x1={pL}
            x2={W - pR}
            initial={
              prefersReduced
                ? false
                : { opacity: 0, y1: refAvgY, y2: refAvgY }
            }
            animate={{ opacity: 1, y1: refAvgY, y2: refAvgY }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : {
                    opacity: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
                    y1: { type: 'spring', stiffness: 360, damping: 34 },
                    y2: { type: 'spring', stiffness: 360, damping: 34 },
                  }
            }
            className="stroke-[#9aa59f] dark:stroke-[#4a5751]"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Soft Area Wash under TL curve */}
          {tlAreaPath && (
            <motion.path
              key={`area-${tlAreaPath}`}
              d={tlAreaPath}
              fill="url(#momTlGrad)"
              initial={prefersReduced ? false : { opacity: 0 }}
              animate={{
                opacity: tlDimmed ? 0.14 : activeScope === 'MS' && focusedSeries === 'ALL' ? 0.55 : 1,
              }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            />
          )}

          {/* Curve 2: Mato Grosso do Sul (Mineral Slate) */}
          {msPath && (
            <motion.path
              key={`ms-${msPath}`}
              d={msPath}
              fill="none"
              className="stroke-[#64748b] dark:stroke-[#94a3b8]"
              strokeDasharray="5 3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={prefersReduced ? false : { pathLength: 0.05, opacity: 0.35 }}
              animate={{
                pathLength: 1,
                opacity: msDimmed ? 0.22 : activeScope === 'MS' || focusedSeries === 'MS' ? 1 : 0.78,
                strokeWidth:
                  focusedSeries === 'MS'
                    ? 2.6
                    : activeScope === 'MS' && focusedSeries === 'ALL'
                      ? 2.45
                      : 1.95,
              }}
              transition={{
                pathLength: {
                  duration: 0.68,
                  delay: 0.06,
                  ease: [0.22, 1, 0.36, 1],
                },
                opacity: { duration: 0.22 },
                strokeWidth: { duration: 0.22 },
              }}
            />
          )}

          {/* Curve 1: Três Lagoas (Casagrande Forest Green) */}
          {tlPath && (
            <motion.path
              key={`tl-${tlPath}`}
              d={tlPath}
              fill="none"
              className="stroke-[#167a45] dark:stroke-[#22a861]"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={prefersReduced ? false : { pathLength: 0.05, opacity: 0.45 }}
              animate={{
                pathLength: 1,
                opacity: tlDimmed ? 0.22 : activeScope === 'TL' || focusedSeries === 'TL' ? 1 : 0.78,
                strokeWidth:
                  focusedSeries === 'TL'
                    ? 2.65
                    : activeScope === 'TL' && focusedSeries === 'ALL'
                      ? 2.45
                      : 1.95,
              }}
              transition={{
                pathLength: {
                  duration: 0.64,
                  ease: [0.22, 1, 0.36, 1],
                },
                opacity: { duration: 0.22 },
                strokeWidth: { duration: 0.22 },
              }}
            />
          )}

          {/* Smooth Spring-Gliding Crosshair & Spread Connector on Hover */}
          {safeActiveIndex !== null && activeItem && (
            <g className="pointer-events-none">
              <motion.line
                y1={pT}
                y2={pT + ph}
                initial={false}
                animate={{ x1: activeCx, x2: activeCx }}
                transition={
                  prefersReduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 36 }
                }
                className="stroke-[#111614]/20 dark:stroke-white/20"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              {!tlDimmed && !msDimmed && (
                <motion.line
                  initial={false}
                  animate={{
                    x1: activeCx,
                    x2: activeCx,
                    y1: activeTlCy,
                    y2: activeMsCy,
                  }}
                  transition={
                    prefersReduced
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 36 }
                  }
                  className="stroke-[#167a45]/65 dark:stroke-[#22a861]/70"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              )}
            </g>
          )}

          {/* Spring-Gliding Active Halos for Both Curves */}
          {!msDimmed && (
            <motion.circle
              r={safeActiveIndex !== null ? 8.5 : 5.5}
              initial={false}
              animate={{ cx: activeCx, cy: activeMsCy }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 34 }
              }
              className="fill-[#64748b]/18 dark:fill-[#94a3b8]/22 pointer-events-none"
            />
          )}
          {!tlDimmed && (
            <motion.circle
              r={safeActiveIndex !== null ? 9 : 6}
              initial={false}
              animate={{ cx: activeCx, cy: activeTlCy }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 34 }
              }
              className="fill-[#167a45]/16 dark:fill-[#22a861]/22 pointer-events-none"
            />
          )}

          {/* Nodes, Collision-Free X Labels & Full-Height Hit Bands */}
          {series.map((item, i) => {
            const cx = xP(i);
            const tlCy = yP(item.tlMomPct);
            const msCy = yP(item.msMomPct);
            const isHovered = safeActiveIndex === i;
            const isLast = i === lastIdx && safeActiveIndex === null;
            const nearHovered =
              safeActiveIndex !== null &&
              !isHovered &&
              Math.abs(cx - xP(safeActiveIndex)) < minLabelSpacing;
            const showLabel =
              isHovered || (visibleXLabelIndices.has(i) && !nearHovered);
            const xLabel = spansMultipleYears ? item.shortLabel : item.m;

            return (
              <g key={item.ym}>
                <circle
                  cx={cx}
                  cy={msCy}
                  r={isHovered ? 4.4 : isLast ? 3.4 : 2.5}
                  opacity={msDimmed ? 0.22 : 1}
                  className={`transition-all duration-150 ${
                    isHovered || isLast
                      ? 'fill-[#64748b] dark:fill-[#94a3b8] stroke-white dark:stroke-[#121715]'
                      : 'fill-white dark:fill-[#121715] stroke-[#64748b] dark:stroke-[#94a3b8]'
                  }`}
                  strokeWidth={isHovered || isLast ? 2 : 1.5}
                />

                <circle
                  cx={cx}
                  cy={tlCy}
                  r={isHovered ? 4.8 : isLast ? 3.8 : 2.7}
                  opacity={tlDimmed ? 0.22 : 1}
                  className={`transition-all duration-150 ${
                    isHovered || isLast
                      ? 'fill-[#167a45] dark:fill-[#22a861] stroke-white dark:stroke-[#121715]'
                      : 'fill-white dark:fill-[#121715] stroke-[#167a45] dark:stroke-[#22a861]'
                  }`}
                  strokeWidth={isHovered || isLast ? 2.2 : 1.6}
                />

                {showLabel && (
                  <text
                    x={cx}
                    y={H - 8}
                    textAnchor="middle"
                    className={`text-[11px] transition-colors duration-150 ${
                      isHovered
                        ? 'fill-[#111614] dark:fill-[#f1f5f3] font-semibold'
                        : 'fill-[#6c7570] dark:fill-[#89968f]'
                    }`}
                  >
                    {xLabel}
                  </text>
                )}

                <rect
                  x={Math.max(pL, cx - slotW / 2)}
                  y={pT}
                  width={slotW}
                  height={ph + 24}
                  fill="transparent"
                  className="cursor-pointer outline-none"
                  tabIndex={0}
                  role="button"
                  aria-label={`${item.fullMonth} frente a ${item.prevLabel}: Três Lagoas ${formatSignedPct(item.tlMomPct, 2)}, Mato Grosso do Sul ${formatSignedPct(item.msMomPct, 2)}`}
                  onMouseEnter={() => setActiveIndex(i)}
                  onFocus={() => setActiveIndex(i)}
                  onBlur={() => setActiveIndex(null)}
                />
              </g>
            );
          })}

          {/* Average Reference Label rendered cleanly above curves with spring-gliding position */}
          <motion.g
            initial={
              prefersReduced
                ? false
                : { opacity: 0, x: bestAvg.boxX, y: bestAvg.boxY }
            }
            animate={{ opacity: 1, x: bestAvg.boxX, y: bestAvg.boxY }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : {
                    opacity: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
                    x: { type: 'spring', stiffness: 380, damping: 34 },
                    y: { type: 'spring', stiffness: 380, damping: 34 },
                  }
            }
            className="pointer-events-none"
          >
            <rect
              x={0}
              y={0}
              width={avgBoxW}
              height={avgBoxH}
              rx={4}
              className="fill-white/92 dark:fill-[#121715]/92"
            />
            <text
              x={6}
              y={11.5}
              className="fill-[#56615b] dark:fill-[#93a098] font-mono text-[10.5px]"
            >
              {avgText}
            </text>
          </motion.g>

          {/* Subtle Peak Callout when idle, with surface plate & clamped inside chart */}
          {safeActiveIndex === null && peakItem && (
            <motion.g
              initial={prefersReduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none"
            >
              <rect
                x={peakBoxX}
                y={peakBoxY}
                width={peakBoxW}
                height={peakBoxH}
                rx={4}
                className="fill-[#f8faf9]/95 dark:fill-[#171f1b]/95 stroke-[#e3e8e5] dark:stroke-[#26302b]"
                strokeWidth={0.85}
              />
              <text
                x={peakBoxX + peakBoxW / 2}
                y={peakBoxY + 12}
                textAnchor="middle"
                className="fill-[#56615b] dark:fill-[#93a098] font-mono text-[10.5px] font-medium"
              >
                {peakText}
              </text>
            </motion.g>
          )}
        </svg>

        {/* Smooth Gliding Detailed MoM Comparison Tooltip */}
        <AnimatePresence>
          {activeItem && safeActiveIndex !== null && (
            <motion.div
              initial={{ opacity: 0, y: 5, scale: 0.98 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                left: `${tooltipLeftPct}%`,
              }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={{
                opacity: { duration: 0.14 },
                y: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
                scale: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
                left: prefersReduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 36 },
              }}
              className="pointer-events-none absolute top-2 z-20 w-[280px] max-w-[calc(100%-16px)] rounded-xl border border-[#dce2de] dark:border-[#2a332f] bg-white/95 dark:bg-[#161c19]/95 backdrop-blur-md p-3.5 shadow-xl shadow-black/[0.07] dark:shadow-black/45"
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#eff2f0] dark:border-[#222a26]">
                <span className="text-[12.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                  {activeItem.fullMonth}
                </span>
                <span className="font-mono text-[11px] text-[#5d6762] dark:text-[#93a098]">
                  vs. {activeItem.prevLabel}
                </span>
              </div>

              <div className="space-y-2 text-[12px] tabular-nums-strict">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#37413c] dark:text-[#cbd5d0]">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-[2.5px] rounded-full bg-[#167a45] dark:bg-[#22a861] shrink-0"
                      />
                      <span>Três Lagoas</span>
                    </span>
                    <span className="font-mono font-semibold text-[#167a45] dark:text-[#22a861]">
                      {formatSignedPct(activeItem.tlMomPct, 2)}
                    </span>
                  </div>
                  <div className="mt-0.5 pl-4 flex items-center justify-between text-[11px] font-mono text-[#68736d] dark:text-[#84928a]">
                    <span>
                      {formatBrl(activeItem.tlPrev)} → {formatBrl(activeItem.tlPrice)}
                    </span>
                    <span>{formatSignedBrl(activeItem.tlDelta)}/L</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#37413c] dark:text-[#cbd5d0]">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-[2.5px] rounded-full bg-[#64748b] dark:bg-[#94a3b8] shrink-0"
                      />
                      <span>MS Estado</span>
                    </span>
                    <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                      {formatSignedPct(activeItem.msMomPct, 2)}
                    </span>
                  </div>
                  <div className="mt-0.5 pl-4 flex items-center justify-between text-[11px] font-mono text-[#68736d] dark:text-[#84928a]">
                    <span>
                      {formatBrl(activeItem.msPrev)} → {formatBrl(activeItem.msPrice)}
                    </span>
                    <span>{formatSignedBrl(activeItem.msDelta)}/L</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#eff2f0] dark:border-[#222a26]">
                  <span className="text-[#5d6762] dark:text-[#93a098]">
                    Diferença (TL − MS)
                  </span>
                  <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                    {activeItem.spreadPp > 0 ? '+' : activeItem.spreadPp < 0 ? '−' : ''}
                    {formatDec(Math.abs(activeItem.spreadPp), 2)} p.p.
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
