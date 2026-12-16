'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AnpMonthPoint,
  formatBrl,
  formatDec,
  formatPointMonthYear,
  formatSignedBrl,
  formatSignedPct,
} from '@/lib/contracts-data';

interface AnpCurveChartProps {
  points: AnpMonthPoint[];
  prevPointBeforeWindow?: AnpMonthPoint | null;
  p0: number;
  thresholdPct: number;
  triggerPrice: number;
  dieselWeight?: number;
  onlyTriggers?: boolean;
  periodLabel?: string;
  vigStartYm?: string | null;
  vigEndYm?: string | null;
  p0Ym?: string | null;
  vigStartLabel?: string;
  vigEndLabel?: string;
  p0DateLabel?: string;
  isVigenciaAtiva?: boolean;
  onResetFilter?: () => void;
  onShowFullArchive?: () => void;
}

interface MilestoneLayout {
  id: 'vigStart' | 'vigEnd' | 'p0';
  idx: number;
  x: number;
  label: string;
  labelW: number;
  labelX: number; // left edge of badge
  tier: number; // 0 = closest to chart top, 1 = stacked above, 2 = stacked higher
  lineClass: string;
  textClass: string;
}

interface RefLabelPlacement {
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  textX: number;
  textY: number;
}

export function AnpCurveChart({
  points,
  prevPointBeforeWindow = null,
  p0,
  thresholdPct,
  triggerPrice,
  dieselWeight = 0.3702,
  onlyTriggers = false,
  periodLabel,
  vigStartYm = null,
  vigEndYm = null,
  p0Ym = null,
  vigStartLabel,
  vigEndLabel,
  p0DateLabel,
  isVigenciaAtiva = true,
  onResetFilter,
  onShowFullArchive,
}: AnpCurveChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const prefersReduced = useReducedMotion();

  const enrichedPoints = points.map((pt, idx) => {
    const prev = idx > 0 ? points[idx - 1] : prevPointBeforeWindow;
    const pct = ((pt.p - p0) / Math.max(0.01, p0)) * 100;
    const over = pct >= thresholdPct;
    const inVigencia =
      (!vigStartYm || pt.ym >= vigStartYm) && (!vigEndYm || pt.ym <= vigEndYm);
    return {
      ...pt,
      prevPrice: prev ? prev.p : null,
      prevLabel: prev ? formatPointMonthYear(prev) : null,
      pct,
      over,
      inVigencia,
    };
  });

  const visiblePoints = onlyTriggers
    ? enrichedPoints.filter((pt) => pt.over)
    : enrichedPoints;

  if (points.length === 0) {
    return (
      <div className="h-[258px] flex flex-col items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29]">
        <p className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
          Sem boletins ANP publicados para a vigência deste contrato
        </p>
        <p className="mt-1 text-[12px] text-[#56615b] dark:text-[#93a098]">
          Os boletins oficiais disponíveis no painel cobrem de Jan/2024 até Out/2026.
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

  if (visiblePoints.length === 0) {
    return (
      <div className="h-[258px] flex flex-col items-center justify-center text-center px-4 rounded-lg bg-[#f8faf9] dark:bg-[#151c19] border border-dashed border-[#dce3df] dark:border-[#242e29]">
        <p className="text-[13.5px] font-medium text-[#111614] dark:text-[#f1f5f3]">
          Nenhuma competência atingiu o gatilho contratual neste período
        </p>
        <p className="mt-1 text-[12px] text-[#56615b] dark:text-[#93a098] tabular-nums-strict">
          O preço médio ANP permaneceu abaixo de {formatBrl(triggerPrice)}/L (+
          {formatDec(thresholdPct, 1)}%)
          {periodLabel ? ` em ${periodLabel}.` : '.'}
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

  const W = 800;
  const pL = 52;
  const pR = 20;
  const pB = 30;
  const pw = W - pL - pR;

  const xP = (i: number) =>
    visiblePoints.length <= 1
      ? pL + pw / 2
      : pL + (i / (visiblePoints.length - 1)) * pw;

  // Build milestone markers and assign collision-free vertical tiers
  const vigStartIdx = vigStartYm
    ? visiblePoints.findIndex((pt) => pt.ym === vigStartYm)
    : -1;
  const vigEndIdx = vigEndYm
    ? visiblePoints.findIndex((pt) => pt.ym === vigEndYm)
    : -1;
  const p0Idx = p0Ym ? visiblePoints.findIndex((pt) => pt.ym === p0Ym) : -1;

  const rawMilestones: Omit<MilestoneLayout, 'tier' | 'labelX'>[] = [];
  if (p0Idx !== -1 && p0Idx !== vigStartIdx && p0Idx !== vigEndIdx) {
    const label = `P0${p0DateLabel ? ` ${p0DateLabel}` : ''}`;
    rawMilestones.push({
      id: 'p0',
      idx: p0Idx,
      x: xP(p0Idx),
      label,
      labelW: Math.ceil(label.length * 6.3 + 12),
      lineClass: 'stroke-[#9aa59f]/70 dark:stroke-[#4a5751]',
      textClass: 'fill-[#56615b] dark:fill-[#93a098]',
    });
  }
  if (vigStartIdx !== -1) {
    const label = `Início${vigStartLabel ? ` ${vigStartLabel}` : ''}`;
    rawMilestones.push({
      id: 'vigStart',
      idx: vigStartIdx,
      x: xP(vigStartIdx),
      label,
      labelW: Math.ceil(label.length * 6.3 + 12),
      lineClass: 'stroke-[#167a45]/45 dark:stroke-[#22a861]/50',
      textClass: 'fill-[#167a45] dark:fill-[#22a861]',
    });
  }
  if (vigEndIdx !== -1 && vigEndIdx !== vigStartIdx) {
    const label = `Fim${vigEndLabel ? ` ${vigEndLabel}` : ''}`;
    rawMilestones.push({
      id: 'vigEnd',
      idx: vigEndIdx,
      x: xP(vigEndIdx),
      label,
      labelW: Math.ceil(label.length * 6.3 + 12),
      lineClass: isVigenciaAtiva
        ? 'stroke-[#64748b]/55 dark:stroke-[#94a3b8]/55'
        : 'stroke-[#b45309]/60 dark:stroke-[#f59e0b]/60',
      textClass: isVigenciaAtiva
        ? 'fill-[#56615b] dark:fill-[#93a098]'
        : 'fill-[#b45309] dark:fill-[#f59e0b]',
    });
  }

  rawMilestones.sort((a, b) => a.x - b.x);

  const tierRightEdges: number[] = [];
  const milestones: MilestoneLayout[] = rawMilestones.map((m) => {
    const clampedLeft = Math.max(
      pL,
      Math.min(W - pR - m.labelW, m.x - m.labelW / 2)
    );
    let tier = 0;
    while (
      tierRightEdges[tier] !== undefined &&
      clampedLeft < tierRightEdges[tier] + 8
    ) {
      tier += 1;
    }
    tierRightEdges[tier] = clampedLeft + m.labelW;
    return {
      ...m,
      labelX: clampedLeft,
      tier,
    };
  });

  const maxTier =
    milestones.length > 0 ? Math.max(...milestones.map((m) => m.tier)) : -1;
  const tierHeight = 19;
  const pT = maxTier >= 1 ? 30 + maxTier * tierHeight : 28;
  const ph = 198;
  const H = pT + ph + pB;

  const spansMultipleYears =
    visiblePoints.length > 1 &&
    visiblePoints[0].year !== visiblePoints[visiblePoints.length - 1].year;

  const slotW =
    visiblePoints.length <= 1 ? pw : pw / Math.max(1, visiblePoints.length - 1);
  const minLabelSpacing = spansMultipleYears ? 48 : 34;
  const labelStride = Math.max(1, Math.ceil(minLabelSpacing / Math.max(1, slotW)));

  const allLows = visiblePoints.map((d) => d.min);
  const allHighs = visiblePoints.map((d) => d.max);
  const minVal = Math.min(...allLows, p0, triggerPrice);
  const maxVal = Math.max(...allHighs, triggerPrice);
  const minY = Math.floor((minVal - 0.14) * 4) / 4;
  const maxY = Math.ceil((maxVal + 0.14) * 4) / 4;
  const spanY = Math.max(0.5, maxY - minY);

  const yP = (v: number) => pT + ph - ((v - minY) / spanY) * ph;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, idx) =>
    Number((minY + (spanY * idx) / tickCount).toFixed(2))
  );

  const linePoints = visiblePoints
    .map((d, i) => `${xP(i).toFixed(1)},${yP(d.p).toFixed(1)}`)
    .join(' ');

  const rangeBandPath =
    visiblePoints.length > 1
      ? `M ${xP(0).toFixed(1)} ${yP(visiblePoints[0].max).toFixed(1)} ` +
        visiblePoints
          .slice(1)
          .map((d, i) => `L ${xP(i + 1).toFixed(1)} ${yP(d.max).toFixed(1)}`)
          .join(' ') +
        ' ' +
        visiblePoints
          .slice()
          .reverse()
          .map(
            (d, revIdx) =>
              `L ${xP(visiblePoints.length - 1 - revIdx).toFixed(1)} ${yP(d.min).toFixed(1)}`
          )
          .join(' ') +
        ' Z'
      : '';

  const areaPath =
    visiblePoints.length > 1
      ? `M ${xP(0).toFixed(1)} ${(pT + ph).toFixed(1)} ` +
        visiblePoints
          .map((d, i) => `L ${xP(i).toFixed(1)} ${yP(d.p).toFixed(1)}`)
          .join(' ') +
        ` L ${xP(visiblePoints.length - 1).toFixed(1)} ${(pT + ph).toFixed(1)} Z`
      : '';

  const linePath =
    visiblePoints.length > 1
      ? visiblePoints
          .map(
            (d, i) =>
              `${i === 0 ? 'M' : 'L'} ${xP(i).toFixed(1)} ${yP(d.p).toFixed(1)}`
          )
          .join(' ')
      : '';

  const firstInVigIdx = visiblePoints.findIndex((pt) => pt.inVigencia);
  const lastInVigIdx = (() => {
    for (let i = visiblePoints.length - 1; i >= 0; i--) {
      if (visiblePoints[i].inVigencia) return i;
    }
    return -1;
  })();
  const hasPreOrPostOutsideVig = visiblePoints.some((pt) => !pt.inVigencia);

  const ty = yP(triggerPrice);
  const p0y = yP(p0);
  const showTriggerLine = triggerPrice >= minY && triggerPrice <= maxY;
  const showP0Line = p0 >= minY && p0 <= maxY;

  // Collision-aware placement for horizontal reference badges (Trigger & Base P0)
  const triggerLabelText = `Gatilho contratual ${formatBrl(triggerPrice)}/L (+${formatDec(thresholdPct, 1)}%)`;
  const p0LabelText = `Base P0 ${formatBrl(p0)}/L`;

  const scoreBoxClearance = (
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number,
    avoidBox?: RefLabelPlacement | null
  ) => {
    if (boxY < pT + 2 || boxY + boxH > pT + ph - 2) return -1000;

    if (avoidBox) {
      const overlapsOther =
        boxX < avoidBox.boxX + avoidBox.boxW + 6 &&
        boxX + boxW + 6 > avoidBox.boxX &&
        boxY < avoidBox.boxY + avoidBox.boxH + 4 &&
        boxY + boxH + 4 > avoidBox.boxY;
      if (overlapsOther) return -500;
    }

    let minDist = 180;
    for (let i = 0; i < visiblePoints.length; i++) {
      const px = xP(i);
      const py = yP(visiblePoints[i].p);
      if (px >= boxX - 10 && px <= boxX + boxW + 10) {
        const dy =
          py < boxY ? boxY - py : py > boxY + boxH ? py - (boxY + boxH) : 0;
        if (dy < minDist) minDist = dy;
      }
    }
    return minDist;
  };

  const pickRefPlacement = (
    lineY: number,
    text: string,
    preferLeft: boolean,
    avoidBox?: RefLabelPlacement | null
  ): RefLabelPlacement => {
    const boxW = Math.ceil(text.length * 6.2 + 12);
    const boxH = 17;
    const candidates: {
      side: 'left' | 'right';
      pos: 'above' | 'below';
      bias: number;
    }[] = [
      { side: preferLeft ? 'left' : 'right', pos: 'above', bias: 2.5 },
      { side: preferLeft ? 'left' : 'right', pos: 'below', bias: 2.0 },
      { side: preferLeft ? 'right' : 'left', pos: 'above', bias: 1.0 },
      { side: preferLeft ? 'right' : 'left', pos: 'below', bias: 0.5 },
    ];

    let best: RefLabelPlacement | null = null;
    let bestScore = -Infinity;

    for (const c of candidates) {
      const boxX = c.side === 'left' ? pL + 4 : W - pR - boxW - 2;
      const boxY = c.pos === 'above' ? lineY - boxH - 4 : lineY + 4;
      const score = scoreBoxClearance(boxX, boxY, boxW, boxH, avoidBox) + c.bias;
      if (score > bestScore) {
        bestScore = score;
        best = {
          boxX,
          boxY,
          boxW,
          boxH,
          textX: boxX + 6,
          textY: boxY + 12,
        };
      }
    }

    return (
      best ?? {
        boxX: pL + 4,
        boxY: Math.max(pT + 2, lineY - boxH - 4),
        boxW,
        boxH,
        textX: pL + 10,
        textY: Math.max(pT + 14, lineY - 9),
      }
    );
  };

  const triggerPlacement = showTriggerLine
    ? pickRefPlacement(ty, triggerLabelText, true)
    : null;
  const p0Placement = showP0Line
    ? pickRefPlacement(p0y, p0LabelText, false, triggerPlacement)
    : null;

  const lastIdx = visiblePoints.length - 1;
  const safeActiveIndex =
    activeIndex !== null && activeIndex < visiblePoints.length
      ? activeIndex
      : null;
  const activePoint =
    safeActiveIndex !== null ? visiblePoints[safeActiveIndex] : null;
  const activePct = activePoint ? activePoint.pct : 0;
  const activeTariffPct = activePct * dieselWeight;
  const activeMomDelta =
    activePoint && activePoint.prevPrice !== null
      ? Number((activePoint.p - activePoint.prevPrice).toFixed(2))
      : null;
  const activeMomPct =
    activePoint && activePoint.prevPrice !== null && activePoint.prevPrice > 0
      ? ((activePoint.p - activePoint.prevPrice) / activePoint.prevPrice) * 100
      : null;
  const activeSpread = activePoint
    ? Number((activePoint.max - activePoint.min).toFixed(2))
    : 0;
  const activeOver = activePoint ? activePoint.over : false;

  const anchorPct =
    safeActiveIndex !== null
      ? visiblePoints.length <= 1
        ? 50
        : (safeActiveIndex / (visiblePoints.length - 1)) * 100
      : 0;
  const tooltipLeftPct =
    anchorPct > 56
      ? Math.max(2, anchorPct - 36)
      : Math.min(60, Math.max(3, anchorPct + 3));

  const activeCx = safeActiveIndex !== null ? xP(safeActiveIndex) : xP(lastIdx);
  const activeCy =
    activePoint !== null
      ? yP(activePoint.p)
      : yP(visiblePoints[lastIdx]?.p ?? p0);

  // Precompute non-overlapping X-axis label visibility
  const visibleXLabelIndices = new Set<number>();
  let lastPlacedX = -Infinity;
  for (let i = 0; i < visiblePoints.length; i++) {
    if (i === 0 || i % labelStride === 0) {
      const cx = xP(i);
      if (cx - lastPlacedX >= minLabelSpacing) {
        // Ensure it won't collide with the mandatory last label
        if (i === lastIdx || xP(lastIdx) - cx >= minLabelSpacing) {
          visibleXLabelIndices.add(i);
          lastPlacedX = cx;
        }
      }
    }
  }
  visibleXLabelIndices.add(lastIdx);

  return (
    <div
      className="relative select-none"
      onMouseLeave={() => setActiveIndex(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full overflow-visible"
        style={{ height: `${H}px` }}
        role="img"
        aria-label={`Curva histórica oficial ANP do preço do Diesel S-10${periodLabel ? ` (${periodLabel})` : ''}`}
      >
        <defs>
          <linearGradient id="anpAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#167a45" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#167a45" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Subtle vigency highlight window when viewing expanded series (e.g. Desde P0) */}
        {hasPreOrPostOutsideVig && firstInVigIdx !== -1 && lastInVigIdx !== -1 && (
          <rect
            x={xP(firstInVigIdx)}
            y={pT}
            width={Math.max(6, xP(lastInVigIdx) - xP(firstInVigIdx))}
            height={ph}
            className="fill-[#167a45]/[0.035] dark:fill-[#22a861]/[0.045]"
          />
        )}

        {/* Horizontal grid */}
        {yTicks.map((t) => {
          const y = yP(t);
          return (
            <g key={t}>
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
                {formatDec(t, 2)}
              </text>
            </g>
          );
        })}

        {/* Collision-free stacked vertical contract milestone markers */}
        {milestones.map((m) => {
          const badgeH = 16;
          const badgeY = pT - 6 - badgeH - m.tier * tierHeight;
          const stemStartY = badgeY + badgeH;

          return (
            <g key={m.id} className="pointer-events-none">
              <line
                x1={m.x}
                y1={stemStartY}
                x2={m.x}
                y2={pT + ph}
                className={m.lineClass}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <rect
                x={m.labelX}
                y={badgeY}
                width={m.labelW}
                height={badgeH}
                rx={4}
                className="fill-[#f8faf9] dark:fill-[#171f1b] stroke-[#e3e8e5] dark:stroke-[#26302b]"
                strokeWidth={0.85}
              />
              <text
                x={m.labelX + m.labelW / 2}
                y={badgeY + 11.5}
                textAnchor="middle"
                className={`${m.textClass} font-mono text-[10px] font-medium`}
              >
                {m.label}
              </text>
            </g>
          );
        })}

        {/* Subtle Min–Max Station Dispersion Envelope */}
        {rangeBandPath && (
          <motion.path
            d={rangeBandPath}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="fill-[#167a45]/[0.055] dark:fill-[#22a861]/[0.07]"
          />
        )}

        {/* Horizontal Reference Dashed Lines (drawn under curve; their labels are drawn above curve) */}
        {showP0Line && (
          <line
            x1={pL}
            y1={p0y}
            x2={W - pR}
            y2={p0y}
            className="stroke-[#9aa59f] dark:stroke-[#4a5751]"
            strokeWidth={1}
            strokeDasharray="2 3"
          />
        )}

        {showTriggerLine && (
          <motion.line
            x1={pL}
            y1={ty}
            x2={W - pR}
            y2={ty}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="stroke-[#c4242a] dark:stroke-[#f05252]"
            strokeWidth={1.25}
            strokeDasharray="5 3"
          />
        )}

        {/* Area Wash */}
        {areaPath && (
          <motion.path
            d={areaPath}
            fill="url(#anpAreaGrad)"
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
        )}

        {/* Animated Price Curve */}
        {linePath && (
          <motion.path
            key={linePoints}
            d={linePath}
            fill="none"
            className="stroke-[#167a45] dark:stroke-[#22a861]"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={prefersReduced ? false : { pathLength: 0.08, opacity: 0.5 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          />
        )}

        {/* Smooth Spring-Gliding Crosshair */}
        {safeActiveIndex !== null && activePoint && (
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
            <motion.line
              x1={pL}
              x2={W - pR}
              initial={false}
              animate={{ y1: activeCy, y2: activeCy }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 36 }
              }
              className="stroke-[#167a45]/25 dark:stroke-[#22a861]/30"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <motion.line
              initial={false}
              animate={{
                x1: activeCx,
                x2: activeCx,
                y1: yP(activePoint.max),
                y2: yP(activePoint.min),
              }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 36 }
              }
              className="stroke-[#167a45]/60 dark:stroke-[#22a861]/65"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Spring-Gliding Active Point Halo */}
        <motion.circle
          r={safeActiveIndex !== null ? 9 : 6.5}
          initial={false}
          animate={{ cx: activeCx, cy: activeCy }}
          transition={
            prefersReduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 420, damping: 34 }
          }
          className="fill-[#167a45]/16 dark:fill-[#22a861]/22 pointer-events-none"
        />

        {/* Data points & collision-free X labels */}
        {visiblePoints.map((d, i) => {
          const cx = xP(i);
          const cy = yP(d.p);
          const isHovered = safeActiveIndex === i;
          const isLast = i === lastIdx && safeActiveIndex === null;
          const nearHovered =
            safeActiveIndex !== null &&
            !isHovered &&
            Math.abs(cx - xP(safeActiveIndex)) < minLabelSpacing;
          const showLabel =
            isHovered || (visibleXLabelIndices.has(i) && !nearHovered);
          const xLabel = spansMultipleYears ? d.shortLabel : d.m;

          return (
            <g key={d.ym}>
              <circle
                cx={cx}
                cy={cy}
                r={isHovered ? 4.8 : isLast ? 3.8 : 2.6}
                opacity={!d.inVigencia && !isHovered ? 0.55 : 1}
                className={`transition-all duration-150 ${
                  isHovered || isLast
                    ? 'fill-[#167a45] dark:fill-[#22a861] stroke-white dark:stroke-[#121715]'
                    : 'fill-white dark:fill-[#121715] stroke-[#167a45] dark:stroke-[#22a861]'
                }`}
                strokeWidth={isHovered || isLast ? 2.2 : 1.5}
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
                aria-label={`${d.fullMonth}: preço médio ANP ${formatBrl(d.p)} por litro`}
                onMouseEnter={() => setActiveIndex(i)}
                onFocus={() => setActiveIndex(i)}
                onBlur={() => setActiveIndex(null)}
              />
            </g>
          );
        })}

        {/* Collision-aware Reference Labels rendered cleanly above curve with surface backdrop */}
        {p0Placement && (
          <g className="pointer-events-none">
            <rect
              x={p0Placement.boxX}
              y={p0Placement.boxY}
              width={p0Placement.boxW}
              height={p0Placement.boxH}
              rx={4}
              className="fill-white/92 dark:fill-[#121715]/92"
            />
            <text
              x={p0Placement.textX}
              y={p0Placement.textY}
              className="fill-[#56615b] dark:fill-[#93a098] font-mono text-[10.5px]"
            >
              {p0LabelText}
            </text>
          </g>
        )}

        {triggerPlacement && (
          <motion.g
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none"
          >
            <rect
              x={triggerPlacement.boxX}
              y={triggerPlacement.boxY}
              width={triggerPlacement.boxW}
              height={triggerPlacement.boxH}
              rx={4}
              className="fill-white/92 dark:fill-[#121715]/92"
            />
            <text
              x={triggerPlacement.textX}
              y={triggerPlacement.textY}
              className="fill-[#c4242a] dark:fill-[#f05252] font-mono text-[10.5px] font-medium"
            >
              {triggerLabelText}
            </text>
          </motion.g>
        )}
      </svg>

      {/* Smooth Gliding Detailed Hover Tooltip */}
      <AnimatePresence>
        {activePoint && safeActiveIndex !== null && (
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
            className="pointer-events-none absolute top-2 z-20 w-[268px] max-w-[calc(100%-16px)] rounded-xl border border-[#dce2de] dark:border-[#2a332f] bg-white/95 dark:bg-[#161c19]/95 backdrop-blur-md p-3.5 shadow-xl shadow-black/[0.07] dark:shadow-black/45"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#eff2f0] dark:border-[#222a26]">
              <div className="min-w-0">
                <span className="text-[12.5px] font-semibold text-[#111614] dark:text-[#f1f5f3]">
                  {activePoint.fullMonth}
                </span>
                {!activePoint.inVigencia && (
                  <span className="ml-1.5 text-[10.5px] font-medium text-[#b45309] dark:text-[#f59e0b]">
                    · Fora da vigência
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  activeOver
                    ? 'text-[#c4242a] dark:text-[#f05252]'
                    : 'text-[#167a45] dark:text-[#22a861]'
                }`}
              >
                {activeOver ? 'Gatilho atingido' : 'Dentro do limiar'}
              </span>
            </div>

            <div className="space-y-1.5 text-[12px] tabular-nums-strict">
              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">
                  Preço médio ANP
                </span>
                <span className="font-mono font-semibold text-[#111614] dark:text-[#f1f5f3]">
                  {formatBrl(activePoint.p)}/L
                </span>
              </div>

              {activeMomDelta !== null && activeMomPct !== null && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#5d6762] dark:text-[#93a098]">
                    vs. {activePoint.prevLabel ?? 'mês anterior'}
                  </span>
                  <span className="font-mono text-[#5d6762] dark:text-[#b2beb7]">
                    {formatSignedBrl(activeMomDelta)} (
                    {formatSignedPct(activeMomPct, 1)})
                  </span>
                </div>
              )}

              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">
                  Faixa Mín – Máx
                </span>
                <span className="font-mono text-[#5d6762] dark:text-[#b2beb7]">
                  {formatDec(activePoint.min)} – {formatDec(activePoint.max)}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">
                  Amplitude nos postos
                </span>
                <span className="font-mono text-[#5d6762] dark:text-[#b2beb7]">
                  {formatBrl(activeSpread)}/L
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-[#5d6762] dark:text-[#93a098]">
                  Base P0 do contrato
                </span>
                <span className="font-mono text-[#5d6762] dark:text-[#b2beb7]">
                  {formatBrl(p0)}/L
                </span>
              </div>

              <div className="flex justify-between gap-2 pt-1.5 border-t border-[#eff2f0] dark:border-[#222a26]">
                <span className="text-[#5d6762] dark:text-[#93a098]">
                  Variação (ΔD) / Tarifa
                </span>
                <span className="font-mono font-semibold">
                  <span
                    className={
                      activeOver
                        ? 'text-[#c4242a] dark:text-[#f05252]'
                        : 'text-[#111614] dark:text-[#f1f5f3]'
                    }
                  >
                    {formatSignedPct(activePct)}
                  </span>
                  <span className="mx-1 text-[#9aa59f] dark:text-[#4a5751]">
                    ·
                  </span>
                  <span className="text-[#167a45] dark:text-[#22a861]">
                    {formatSignedPct(activeTariffPct)}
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
