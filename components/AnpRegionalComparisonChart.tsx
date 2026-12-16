'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AnpMonthPoint,
  AnpScopeKey,
  formatBrl,
  formatDec,
  formatSignedBrl,
  formatSignedPct,
} from '@/lib/contracts-data';

interface AnpRegionalComparisonChartProps {
  tlPoints: AnpMonthPoint[];
  msPoints: AnpMonthPoint[];
  prevTlPoint?: AnpMonthPoint | null;
  prevMsPoint?: AnpMonthPoint | null;
  activeScope?: AnpScopeKey;
  p0: number;
  triggerPrice: number;
  allowedMonths?: string[] | null;
  periodLabel?: string;
  onResetFilter?: () => void;
  onShowFullArchive?: () => void;
}

export function AnpRegionalComparisonChart({
  tlPoints,
  msPoints,
  prevTlPoint = null,
  prevMsPoint = null,
  activeScope = 'TL',
  p0,
  triggerPrice,
  allowedMonths = null,
  periodLabel,
  onResetFilter,
  onShowFullArchive,
}: AnpRegionalComparisonChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const prefersReduced = useReducedMotion();

  const W = 800;
  const H = 250;
  const pL = 54;
  const pR = 18;
  const pT = 24;
  const pB = 30;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const msByYm = new Map(msPoints.map((pt) => [pt.ym, pt]));

  const allMerged = tlPoints.map((tl, idx) => {
    const ms = msByYm.get(tl.ym) ?? msPoints[idx] ?? tl;
    const prevTl = idx > 0 ? tlPoints[idx - 1] : prevTlPoint;
    const prevMs =
      idx > 0
        ? msByYm.get(tlPoints[idx - 1].ym) ?? msPoints[idx - 1] ?? prevTl
        : prevMsPoint;
    const diff = Number((tl.p - ms.p).toFixed(2));
    const diffPct = ms.p > 0 ? (diff / ms.p) * 100 : 0;
    const tlPctP0 = ((tl.p - p0) / Math.max(0.01, p0)) * 100;
    const msPctP0 = ((ms.p - p0) / Math.max(0.01, p0)) * 100;
    const tlMom = prevTl ? Number((tl.p - prevTl.p).toFixed(2)) : null;
    const msMom = prevMs ? Number((ms.p - prevMs.p).toFixed(2)) : null;
    return {
      ym: tl.ym,
      year: tl.year,
      m: tl.m,
      shortLabel: tl.shortLabel,
      fullMonth: tl.fullMonth,
      tlPrice: tl.p,
      tlMin: tl.min,
      tlMax: tl.max,
      msPrice: ms.p,
      msMin: ms.min,
      msMax: ms.max,
      diff,
      diffPct,
      tlPctP0,
      msPctP0,
      tlMom,
      msMom,
    };
  });

  if (allMerged.length === 0) {
    return (
      <div className="h-[250px] flex flex-col items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29]">
        <p className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
          Sem dados comparativos entre praças na vigência selecionada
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

  const merged =
    allowedMonths !== null
      ? allMerged.filter((item) => allowedMonths.includes(item.ym))
      : allMerged;

  if (merged.length === 0) {
    return (
      <div className="h-[250px] flex flex-col items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29]">
        <p className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
          Nenhuma competência com gatilho para comparar entre praças
        </p>
        <p className="mt-1 text-[12px] text-[#56615b] dark:text-[#93a098]">
          Altere o filtro para visualizar todos os meses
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
    merged.length > 1 && merged[0].year !== merged[merged.length - 1].year;

  const allValues = merged.flatMap((d) => [d.tlPrice, d.msPrice]);
  const minData = Math.min(...allValues);
  const maxData = Math.max(...allValues, triggerPrice);

  const minY = Math.floor((minData - 0.35) * 4) / 4;
  const maxY = Math.ceil((maxData + 0.15) * 4) / 4;
  const spanY = Math.max(0.5, maxY - minY);

  const yP = (v: number) =>
    pT + ph - (Math.max(0, Math.min(spanY, v - minY)) / spanY) * ph;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) =>
    Number((minY + (spanY * i) / tickCount).toFixed(2))
  );

  const slotW = pw / Math.max(1, merged.length);
  const minLabelSpacing = spansMultipleYears ? 48 : 34;
  const labelStride = Math.max(1, Math.ceil(minLabelSpacing / Math.max(1, slotW)));

  const visibleXLabelIndices = new Set<number>();
  let lastPlacedX = -Infinity;
  const lastIdx = merged.length - 1;
  for (let i = 0; i < merged.length; i++) {
    if (i === 0 || i % labelStride === 0) {
      const cx = pL + (i + 0.5) * slotW;
      const lastCx = pL + (lastIdx + 0.5) * slotW;
      if (
        cx - lastPlacedX >= minLabelSpacing &&
        (i === lastIdx || lastCx - cx >= minLabelSpacing)
      ) {
        visibleXLabelIndices.add(i);
        lastPlacedX = cx;
      }
    }
  }
  visibleXLabelIndices.add(lastIdx);

  const pairGap = merged.length > 18 ? 2 : 3.5;
  const barW = Math.max(4, Math.min(24, (slotW * 0.66 - pairGap) / 2));
  const pairTotalW = barW * 2 + pairGap;

  const showTriggerLine = triggerPrice >= minY && triggerPrice <= maxY;
  const triggerY = yP(triggerPrice);
  const triggerLabelText = `Gatilho ${formatBrl(triggerPrice)}/L`;
  const triggerBoxW = Math.ceil(triggerLabelText.length * 6.2 + 12);
  const triggerBoxH = 16;
  const triggerBoxY =
    triggerY - triggerBoxH - 4 >= pT
      ? triggerY - triggerBoxH - 4
      : triggerY + 4;
  // Place trigger label on the side with lower bar peaks so it doesn't sit over tall bars
  const leftPeak = merged
    .slice(0, Math.max(1, Math.ceil(merged.length / 3)))
    .reduce((acc, d) => Math.max(acc, d.tlPrice, d.msPrice), 0);
  const rightPeak = merged
    .slice(Math.max(0, merged.length - Math.ceil(merged.length / 3)))
    .reduce((acc, d) => Math.max(acc, d.tlPrice, d.msPrice), 0);
  const triggerBoxX =
    leftPeak <= rightPeak ? pL + 4 : W - pR - triggerBoxW - 2;

  const safeActiveIndex =
    activeIndex !== null && activeIndex < merged.length ? activeIndex : null;
  const activeItem = safeActiveIndex !== null ? merged[safeActiveIndex] : null;

  const anchorPct =
    safeActiveIndex !== null
      ? ((safeActiveIndex + 0.5) / Math.max(1, merged.length)) * 100
      : 0;
  const tooltipLeftPct =
    anchorPct > 56
      ? Math.max(2, anchorPct - 38)
      : Math.min(58, Math.max(3, anchorPct + 3));

  const activeTopY = activeItem
    ? yP(Math.max(activeItem.tlPrice, activeItem.msPrice))
    : pT;

  return (
    <div
      className="relative select-none"
      onMouseLeave={() => setActiveIndex(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[250px] overflow-visible"
        role="img"
        aria-label={`Gráfico de barras comparando o preço mensal do Diesel S-10 entre Três Lagoas e Mato Grosso do Sul${periodLabel ? ` (${periodLabel})` : ''}`}
      >
        {/* Horizontal Grid */}
        {yTicks.map((tick) => {
          const y = yP(tick);
          return (
            <g key={tick}>
              <line
                x1={pL}
                y1={y}
                x2={W - pR}
                y2={y}
                className="stroke-[#ecefeb] dark:stroke-[#1f2623]"
                strokeWidth={1}
              />
              <text
                x={pL - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-[#6c7570] dark:fill-[#7f8c85] font-mono text-[11px]"
              >
                {formatDec(tick, 2)}
              </text>
            </g>
          );
        })}

        {/* Contractual Trigger Reference Line (label rendered cleanly above bars below) */}
        {showTriggerLine && (
          <motion.line
            x1={pL}
            y1={triggerY}
            x2={W - pR}
            y2={triggerY}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="stroke-[#c4242a] dark:stroke-[#f05252]"
            strokeWidth={1.25}
            strokeDasharray="5 3"
          />
        )}

        {/* Spring-Gliding Horizontal Guide at Hovered Month Peak */}
        {activeItem && safeActiveIndex !== null && (
          <motion.line
            x1={pL}
            x2={W - pR}
            initial={false}
            animate={{ y1: activeTopY, y2: activeTopY }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 36 }
            }
            className="stroke-[#167a45]/25 dark:stroke-[#22a861]/30 pointer-events-none"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}

        {/* Grouped Bars per Month */}
        {merged.map((item, idx) => {
          const slotX = pL + idx * slotW;
          const slotCx = slotX + slotW / 2;
          const groupStartX = slotX + (slotW - pairTotalW) / 2;
          const tlX = groupStartX;
          const msX = groupStartX + barW + pairGap;

          const tlY = yP(item.tlPrice);
          const tlH = Math.max(4, pT + ph - tlY);

          const msY = yP(item.msPrice);
          const msH = Math.max(4, pT + ph - msY);

          const isHovered = safeActiveIndex === idx;
          const isDimmed = safeActiveIndex !== null && !isHovered;
          const nearHovered =
            safeActiveIndex !== null &&
            !isHovered &&
            Math.abs(slotCx - (pL + (safeActiveIndex + 0.5) * slotW)) <
              minLabelSpacing;
          const showLabel =
            isHovered || (visibleXLabelIndices.has(idx) && !nearHovered);
          const xLabel = spansMultipleYears ? item.shortLabel : item.m;
          const hoverDeltaText = formatSignedBrl(item.diff);
          const hoverDeltaW = Math.ceil(hoverDeltaText.length * 6.2 + 10);
          const hoverDeltaY = Math.max(6, Math.min(tlY, msY) - 20);

          return (
            <g
              key={item.ym}
              className="cursor-pointer outline-none"
              tabIndex={0}
              role="button"
              aria-label={`${item.fullMonth}: Três Lagoas ${formatBrl(item.tlPrice)} por litro, Mato Grosso do Sul ${formatBrl(item.msPrice)} por litro`}
              onMouseEnter={() => setActiveIndex(idx)}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex(null)}
            >
              {/* Subtle vertical hover lane */}
              <rect
                x={slotX + 2}
                y={pT}
                width={Math.max(4, slotW - 4)}
                height={ph}
                rx={5}
                className={`transition-colors duration-150 ${
                  isHovered
                    ? 'fill-[#111614]/[0.04] dark:fill-white/[0.045]'
                    : 'fill-transparent'
                }`}
              />

              {/* Bar 1: Três Lagoas (Casagrande Green) */}
              <motion.rect
                x={tlX}
                y={tlY}
                width={barW}
                height={tlH}
                rx={3}
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
                initial={prefersReduced ? false : { scaleY: 0, opacity: 0 }}
                animate={{
                  scaleY: 1,
                  opacity: isDimmed ? 0.34 : activeScope === 'TL' || isHovered ? 1 : 0.72,
                }}
                transition={{
                  scaleY: {
                    duration: 0.62,
                    delay: Math.min(0.32, 0.04 + idx * 0.024),
                    ease: [0.22, 1, 0.36, 1],
                  },
                  opacity: {
                    duration: 0.22,
                    ease: [0.22, 1, 0.36, 1],
                  },
                }}
                className={`transition-colors duration-150 ${
                  isHovered
                    ? 'fill-[#126237] dark:fill-[#2ec274]'
                    : 'fill-[#167a45] dark:fill-[#22a861]'
                }`}
              />

              {/* Bar 2: Mato Grosso do Sul (Refined Mineral Slate) */}
              <motion.rect
                x={msX}
                y={msY}
                width={barW}
                height={msH}
                rx={3}
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
                initial={prefersReduced ? false : { scaleY: 0, opacity: 0 }}
                animate={{
                  scaleY: 1,
                  opacity: isDimmed ? 0.34 : activeScope === 'MS' || isHovered ? 1 : 0.72,
                }}
                transition={{
                  scaleY: {
                    duration: 0.62,
                    delay: Math.min(0.36, 0.075 + idx * 0.024),
                    ease: [0.22, 1, 0.36, 1],
                  },
                  opacity: {
                    duration: 0.22,
                    ease: [0.22, 1, 0.36, 1],
                  },
                }}
                className={`transition-colors duration-150 ${
                  isHovered || activeScope === 'MS'
                    ? 'fill-[#475569] dark:fill-[#94a3b8]'
                    : 'fill-[#7c8c99] dark:fill-[#64748b]'
                }`}
              />

              {/* Inline spread label right above active pair with clean backdrop */}
              {isHovered && (
                <g className="pointer-events-none">
                  <rect
                    x={Math.max(pL, Math.min(W - pR - hoverDeltaW, slotCx - hoverDeltaW / 2))}
                    y={hoverDeltaY}
                    width={hoverDeltaW}
                    height={16}
                    rx={4}
                    className="fill-white/95 dark:fill-[#121715]/95"
                  />
                  <text
                    x={
                      Math.max(
                        pL + hoverDeltaW / 2,
                        Math.min(W - pR - hoverDeltaW / 2, slotCx)
                      )
                    }
                    y={hoverDeltaY + 11.5}
                    textAnchor="middle"
                    className="fill-[#111614] dark:fill-[#f1f5f3] font-mono text-[10.5px] font-semibold"
                  >
                    {hoverDeltaText}
                  </text>
                </g>
              )}

              {/* Month X Label */}
              {showLabel && (
                <text
                  x={slotCx}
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
            </g>
          );
        })}

        {/* Trigger label rendered above bars with clean surface backdrop */}
        {showTriggerLine && (
          <motion.g
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none"
          >
            <rect
              x={triggerBoxX}
              y={triggerBoxY}
              width={triggerBoxW}
              height={triggerBoxH}
              rx={4}
              className="fill-white/92 dark:fill-[#121715]/92"
            />
            <text
              x={triggerBoxX + 6}
              y={triggerBoxY + 11.5}
              className="fill-[#c4242a] dark:fill-[#f05252] font-mono text-[10.5px] font-medium"
            >
              {triggerLabelText}
            </text>
          </motion.g>
        )}
      </svg>

      {/* Smooth Gliding Comparison Tooltip */}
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
            className="pointer-events-none absolute top-2 z-20 w-[274px] max-w-[calc(100%-16px)] rounded-xl border border-[#dce2de] dark:border-[#2a332f] bg-white/95 dark:bg-[#161c19]/95 backdrop-blur-md p-3.5 shadow-xl shadow-black/[0.07] dark:shadow-black/45"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#eff2f0] dark:border-[#222a26]">
              <span className="text-[12.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                {activeItem.fullMonth}
              </span>
              <span className="font-mono text-[11px] text-[#5d6762] dark:text-[#93a098]">
                Comparativo TL × MS
              </span>
            </div>

            <div className="space-y-2 text-[12px] tabular-nums-strict">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#37413c] dark:text-[#cbd5d0] font-medium">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-[2px] bg-[#167a45] dark:bg-[#22a861] shrink-0"
                    />
                    <span>Três Lagoas</span>
                  </span>
                  <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                    {formatBrl(activeItem.tlPrice)}/L
                    <span className="ml-1.5 text-[11px] font-normal text-[#68736d] dark:text-[#89968f]">
                      ({formatSignedPct(activeItem.tlPctP0, 1)})
                    </span>
                  </span>
                </div>
                <div className="mt-0.5 pl-3.5 flex justify-between text-[11px] text-[#68736d] dark:text-[#84928a] font-mono">
                  <span>
                    Faixa {formatDec(activeItem.tlMin)}–{formatDec(activeItem.tlMax)}
                  </span>
                  {activeItem.tlMom !== null && (
                    <span>MoM {formatSignedBrl(activeItem.tlMom)}</span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#37413c] dark:text-[#cbd5d0] font-medium">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-[2px] bg-[#7c8c99] dark:bg-[#64748b] shrink-0"
                    />
                    <span>MS Estado</span>
                  </span>
                  <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                    {formatBrl(activeItem.msPrice)}/L
                    <span className="ml-1.5 text-[11px] font-normal text-[#68736d] dark:text-[#89968f]">
                      ({formatSignedPct(activeItem.msPctP0, 1)})
                    </span>
                  </span>
                </div>
                <div className="mt-0.5 pl-3.5 flex justify-between text-[11px] text-[#68736d] dark:text-[#84928a] font-mono">
                  <span>
                    Faixa {formatDec(activeItem.msMin)}–{formatDec(activeItem.msMax)}
                  </span>
                  {activeItem.msMom !== null && (
                    <span>MoM {formatSignedBrl(activeItem.msMom)}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#eff2f0] dark:border-[#222a26]">
                <span className="text-[#5d6762] dark:text-[#93a098]">
                  Diferença (TL − MS)
                </span>
                <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                  {formatSignedBrl(activeItem.diff)}/L
                  <span className="ml-1 text-[11px] font-normal text-[#68736d] dark:text-[#89968f]">
                    ({formatSignedPct(activeItem.diffPct, 2)})
                  </span>
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
