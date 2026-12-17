'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AnpMonthPoint,
  formatBrl,
  formatDec,
  formatSignedBrl,
  formatSignedPct,
} from '@/lib/contracts-data';

interface MonthlyDeviationChartProps {
  points: AnpMonthPoint[];
  p0: number;
  thresholdPct: number;
  dieselWeight?: number;
  selectedYm?: string | null;
  onSelectMonth?: (point: AnpMonthPoint | null) => void;
}

export function MonthlyDeviationChart({
  points,
  p0,
  thresholdPct,
  dieselWeight = 0.3702,
  selectedYm = null,
  onSelectMonth,
}: MonthlyDeviationChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const prefersReduced = useReducedMotion();

  const W = 560;
  const H = 196;
  const pL = 42;
  const pR = 14;
  const pT = 22;
  const pB = 28;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  if (points.length === 0) {
    return (
      <div className="h-[196px] flex items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29] text-[12.5px] text-[#56615b] dark:text-[#93a098]">
        Sem boletins ANP publicados dentro da vigência configurada para este contrato.
      </div>
    );
  }

  const spansMultipleYears =
    points.length > 1 && points[0].year !== points[points.length - 1].year;

  const triggerPrice = Number((p0 * (1 + thresholdPct / 100)).toFixed(2));

  const computed = points.map((d, idx) => {
    const pct = ((d.p - p0) / Math.max(0.01, p0)) * 100;
    const prev = idx > 0 ? points[idx - 1] : null;
    const momDelta = prev ? Number((d.p - prev.p).toFixed(2)) : null;
    const momPct = prev && prev.p > 0 ? ((d.p - prev.p) / prev.p) * 100 : null;
    const tariffImpactPct = pct * dieselWeight;
    const priceDiffToTrigger = Number((d.p - triggerPrice).toFixed(2));
    return {
      ...d,
      pct,
      clampedPct: Math.max(0, pct),
      over: pct >= thresholdPct,
      priceDiffToTrigger,
      momDelta,
      momPct,
      tariffImpactPct,
    };
  });

  const maxDataPct = Math.max(
    ...computed.map((c) => c.clampedPct),
    thresholdPct
  );
  const maxPct = Math.max(24, Math.ceil((maxDataPct + 4) / 4) * 4);
  const yOf = (pct: number) =>
    pT + ph - (Math.max(0, Math.min(maxPct, pct)) / maxPct) * ph;

  const gridStep = maxPct <= 24 ? 8 : Math.ceil(maxPct / 3 / 4) * 4;
  const baseTicks = [0, gridStep, gridStep * 2, maxPct].filter(
    (v, idx, arr) => v <= maxPct && arr.indexOf(v) === idx
  );

  const slotW = pw / Math.max(1, computed.length);
  const minLabelSpacing = spansMultipleYears ? 46 : 32;
  const xLabelStride = Math.max(1, Math.ceil(minLabelSpacing / Math.max(1, slotW)));
  const lastIdx = computed.length - 1;
  const visibleXLabelIndices = new Set<number>();
  let lastPlacedX = -Infinity;
  for (let i = 0; i < computed.length; i++) {
    if (i === 0 || i % xLabelStride === 0) {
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

  const bw = Math.min(34, slotW * 0.52);
  const selectedIdx =
    selectedYm !== null ? computed.findIndex((c) => c.ym === selectedYm) : -1;
  const safeSelectedIndex = selectedIdx >= 0 ? selectedIdx : null;
  const safeActiveIndex =
    activeIndex !== null && activeIndex < computed.length ? activeIndex : null;
  const focusIndex = safeActiveIndex ?? safeSelectedIndex;
  const activeItem = safeActiveIndex !== null ? computed[safeActiveIndex] : null;

  const anchorPct =
    safeActiveIndex !== null
      ? ((safeActiveIndex + 0.5) / Math.max(1, computed.length)) * 100
      : 0;
  const tooltipLeftPct =
    anchorPct > 52
      ? Math.max(2, anchorPct - 48)
      : Math.min(50, Math.max(2, anchorPct + 4));

  const thresholdY = yOf(thresholdPct);
  const triggerText = `Gatilho +${formatDec(thresholdPct, 1)}%`;
  const triggerBoxW = Math.ceil(triggerText.length * 6.1 + 10);
  const triggerBoxH = 16;
  const triggerBoxY =
    thresholdY - triggerBoxH - 4 >= pT
      ? thresholdY - triggerBoxH - 4
      : thresholdY + 4;
  const leftAvg = computed
    .slice(0, Math.max(1, Math.ceil(computed.length / 3)))
    .reduce((acc, c) => Math.max(acc, c.clampedPct), 0);
  const rightAvg = computed
    .slice(Math.max(0, computed.length - Math.ceil(computed.length / 3)))
    .reduce((acc, c) => Math.max(acc, c.clampedPct), 0);
  const triggerBoxX = leftAvg <= rightAvg ? pL + 4 : W - pR - triggerBoxW - 2;

  return (
    <div
      className="relative select-none"
      onMouseLeave={() => setActiveIndex(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[196px] overflow-visible"
        role="img"
        aria-label="Desvio percentual mensal do diesel S-10 sobre a base P0 na vigência do contrato"
      >
        {/* Horizontal grid lines */}
        {baseTicks.map((g) => {
          const y = yOf(g);
          return (
            <g key={g}>
              <line
                x1={pL}
                y1={y}
                x2={W - pR}
                y2={y}
                className="stroke-[#ecefeb] dark:stroke-[#1f2623]"
                strokeWidth={1}
              />
              <text
                x={pL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#6c7570] dark:fill-[#7f8c85] font-mono text-[11px]"
              >
                {g}%
              </text>
            </g>
          );
        })}

        {/* Contractual trigger dashed threshold line (label rendered cleanly above bars) */}
        <motion.line
          x1={pL}
          y1={thresholdY}
          x2={W - pR}
          y2={thresholdY}
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.42, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="stroke-[#c4242a] dark:stroke-[#f05252]"
          strokeWidth={1.25}
          strokeDasharray="4 3"
        />

        {/* Smooth Horizontal Hover Guide connecting active bar top to Y-axis */}
        {activeItem && safeActiveIndex !== null && (
          <motion.line
            x1={pL}
            x2={W - pR}
            initial={false}
            animate={{
              y1: yOf(activeItem.clampedPct),
              y2: yOf(activeItem.clampedPct),
              opacity: 1,
            }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 36 }
            }
            className="stroke-[#167a45]/30 dark:stroke-[#22a861]/35 pointer-events-none"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}

        {/* Bars + interactive hit slots */}
        {computed.map((item, idx) => {
          const slotX = pL + idx * slotW;
          const slotCx = slotX + slotW / 2;
          const x = slotX + (slotW - bw) / 2;
          const y = yOf(item.clampedPct);
          const h = Math.max(3, pT + ph - y);
          const isHovered = safeActiveIndex === idx;
          const isSelected = safeSelectedIndex === idx;
          const isHighlighted = isHovered || isSelected;
          const isDimmed = focusIndex !== null && !isHighlighted;
          const nearHovered =
            focusIndex !== null &&
            !isHighlighted &&
            Math.abs(slotCx - (pL + (focusIndex + 0.5) * slotW)) <
              minLabelSpacing;
          const showLabel =
            isHighlighted || (visibleXLabelIndices.has(idx) && !nearHovered);
          const xLabel = spansMultipleYears ? item.shortLabel : item.m;
          const hoverPctText = formatSignedPct(item.pct, 1);
          const hoverPctW = Math.ceil(hoverPctText.length * 6.1 + 10);
          const hoverPctY = Math.max(4, y - 19);
          const rawPoint = points[idx];

          const handleToggleSelect = () => {
            if (!onSelectMonth) return;
            onSelectMonth(isSelected ? null : rawPoint);
          };

          return (
            <g
              key={item.ym}
              className="cursor-pointer outline-none"
              tabIndex={0}
              role="button"
              aria-pressed={onSelectMonth ? isSelected : undefined}
              aria-label={`${item.fullMonth}: ${formatBrl(item.p)} por litro, variação ${formatSignedPct(item.pct)}${onSelectMonth ? (isSelected ? ' (selecionado — clique para limpar)' : ' (clique para aplicar na memória)') : ''}`}
              onClick={handleToggleSelect}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleToggleSelect();
                }
              }}
              onMouseEnter={() => setActiveIndex(idx)}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex(null)}
            >
              {/* Subtle vertical hover/selected lane */}
              <rect
                x={slotX + 2}
                y={pT}
                width={Math.max(4, slotW - 4)}
                height={ph}
                rx={5}
                className={`transition-colors duration-150 ${
                  isSelected
                    ? 'fill-[#167a45]/[0.10] dark:fill-[#22a861]/[0.14]'
                    : isHovered
                      ? 'fill-[#111614]/[0.04] dark:fill-white/[0.045]'
                      : 'fill-transparent'
                }`}
              />

              {/* GPU-composited bar with progressive left-to-right mount wave */}
              <motion.rect
                x={x}
                y={y}
                width={bw}
                height={h}
                rx={3}
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
                initial={prefersReduced ? false : { scaleY: 0, opacity: 0 }}
                animate={{
                  scaleY: 1,
                  opacity: isDimmed ? 0.36 : 1,
                }}
                transition={{
                  scaleY: {
                    duration: 0.56,
                    delay: Math.min(0.28, 0.03 + idx * 0.024),
                    ease: [0.22, 1, 0.36, 1],
                  },
                  opacity: {
                    duration: focusIndex !== null ? 0.15 : 0.38,
                    delay:
                      focusIndex !== null
                        ? 0
                        : Math.min(0.28, 0.03 + idx * 0.024),
                    ease: [0.22, 1, 0.36, 1],
                  },
                }}
                className={`transition-colors duration-150 ${
                  isSelected ? 'stroke-[#111614] dark:stroke-[#f1f5f3]' : ''
                } ${
                  item.over
                    ? isHighlighted
                      ? 'fill-[#126237] dark:fill-[#2ec274]'
                      : 'fill-[#167a45] dark:fill-[#22a861]'
                    : isHighlighted
                      ? 'fill-[#68736d] dark:fill-[#6f7d76]'
                      : 'fill-[#cfd6d2] dark:fill-[#333d38]'
                }`}
                strokeWidth={isSelected ? 1.5 : 0}
              />

              {/* Crisp floating delta label right above active/selected bar with backdrop */}
              {isHighlighted && (
                <g className="pointer-events-none">
                  <rect
                    x={Math.max(pL, Math.min(W - pR - hoverPctW, slotCx - hoverPctW / 2))}
                    y={hoverPctY}
                    width={hoverPctW}
                    height={15}
                    rx={4}
                    className="fill-white/95 dark:fill-[#121715]/95"
                  />
                  <text
                    x={Math.max(
                      pL + hoverPctW / 2,
                      Math.min(W - pR - hoverPctW / 2, slotCx)
                    )}
                    y={hoverPctY + 11}
                    textAnchor="middle"
                    className="fill-[#111614] dark:fill-[#f1f5f3] font-mono text-[10.5px] font-semibold"
                  >
                    {hoverPctText}
                  </text>
                </g>
              )}

              {/* Month label */}
              {showLabel && (
                <text
                  x={slotCx}
                  y={H - 8}
                  textAnchor="middle"
                  className={`text-[11px] transition-colors duration-150 ${
                    isHighlighted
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
        <motion.g
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.42, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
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
            x={triggerBoxX + 5}
            y={triggerBoxY + 11.5}
            className="fill-[#c4242a] dark:fill-[#f05252] font-mono text-[10.5px] font-medium"
          >
            {triggerText}
          </text>
        </motion.g>
      </svg>

      {/* Smooth Gliding Stripe/Ramp Floating Hover Tooltip */}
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
            className="pointer-events-none absolute top-1 z-20 w-[244px] max-w-[calc(100%-16px)] rounded-xl border border-[#dce2de] dark:border-[#2a332f] bg-white/95 dark:bg-[#161c19]/95 backdrop-blur-md p-3.5 shadow-xl shadow-black/[0.07] dark:shadow-black/45"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#eff2f0] dark:border-[#222a26]">
              <span className="text-[12.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                {activeItem.fullMonth}
              </span>
              <span
                className={`text-[11.5px] font-mono font-semibold tabular-nums-strict ${
                  activeItem.over
                    ? 'text-[#c4242a] dark:text-[#f05252]'
                    : 'text-[#167a45] dark:text-[#22a861]'
                }`}
              >
                {formatSignedPct(activeItem.pct)}
              </span>
            </div>

            <div className="space-y-1.5 text-[11.5px] tabular-nums-strict">
              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">Média ANP</span>
                <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                  {formatBrl(activeItem.p)}/L
                </span>
              </div>

              {activeItem.momDelta !== null && activeItem.momPct !== null && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#5d6762] dark:text-[#93a098]">vs. mês anterior</span>
                  <span className="font-mono text-[#5d6762] dark:text-[#b2beb7]">
                    {formatSignedBrl(activeItem.momDelta)} ({formatSignedPct(activeItem.momPct, 1)})
                  </span>
                </div>
              )}

              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">Faixa Mín–Máx</span>
                <span className="font-mono text-[#5d6762] dark:text-[#b2beb7]">
                  {formatDec(activeItem.min)} – {formatDec(activeItem.max)}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">Reajuste na tarifa</span>
                <span className="font-mono font-medium text-[#167a45] dark:text-[#22a861]">
                  {formatSignedPct(activeItem.tariffImpactPct, 2)}
                </span>
              </div>

              <div className="flex justify-between gap-2 pt-1.5 border-t border-[#eff2f0] dark:border-[#222a26]">
                <span className="text-[#5d6762] dark:text-[#93a098]">vs. Gatilho</span>
                <span
                  className={`font-medium font-mono ${
                    activeItem.over
                      ? 'text-[#c4242a] dark:text-[#f05252]'
                      : 'text-[#167a45] dark:text-[#22a861]'
                  }`}
                >
                  {activeItem.over
                    ? `+${formatBrl(Math.abs(activeItem.priceDiffToTrigger))}/L acima`
                    : `faltam ${formatBrl(Math.abs(activeItem.priceDiffToTrigger))}/L`}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
