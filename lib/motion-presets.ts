import type { Transition, Variants } from 'motion/react';

export const EASE_OUT_SMOOTH: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const tabContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.015,
    },
  },
};

export const headerRevealVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.3,
      ease: EASE_OUT_SMOOTH,
    },
  },
};

export const cardGridVariants: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.065,
    },
  },
};

export const cardRevealVariants: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.992 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.38,
      ease: EASE_OUT_SMOOTH,
    },
  },
};

export const kpiStripVariants: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.994 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.36,
      ease: EASE_OUT_SMOOTH,
      staggerChildren: 0.045,
      delayChildren: 0.04,
    },
  },
};

export const kpiCellVariants: Variants = {
  hidden: { opacity: 0, y: 7 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.28,
      ease: EASE_OUT_SMOOTH,
    },
  },
};

export const tableRowInitial = { opacity: 0, y: 6 };
export const tableRowAnimate = { opacity: 1, y: 0 };

export function getTableRowTransition(idx: number, baseDelay = 0.09): Transition {
  return {
    duration: 0.28,
    delay: baseDelay + Math.min(idx * 0.032, 0.28),
    ease: EASE_OUT_SMOOTH,
  };
}

export const KPI_SPRING_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 28,
  mass: 0.72,
};

export const highlightKpiHover = {
  scale: 1.012,
  y: -2,
  transition: KPI_SPRING_TRANSITION,
};

export const highlightKpiTap = {
  scale: 0.995,
  y: 0,
  transition: { duration: 0.12, ease: EASE_OUT_SMOOTH },
};

export const metricKpiHover = {
  scale: 1.018,
  y: -2,
  transition: KPI_SPRING_TRANSITION,
};

export const metricKpiTap = {
  scale: 0.992,
  y: 0,
  transition: { duration: 0.12, ease: EASE_OUT_SMOOTH },
};

export const FILTER_SPRING_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 36,
  mass: 0.72,
};

export const chartSwapVariants: Variants = {
  initial: { opacity: 0, y: 8, scale: 0.995 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.28,
      ease: EASE_OUT_SMOOTH,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.995,
    transition: {
      duration: 0.16,
      ease: EASE_OUT_SMOOTH,
    },
  },
};

export const labelSwapVariants: Variants = {
  initial: { opacity: 0, y: 4 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: EASE_OUT_SMOOTH,
    },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: {
      duration: 0.13,
      ease: EASE_OUT_SMOOTH,
    },
  },
};

export const tableRowExit = {
  opacity: 0,
  y: -4,
  transition: {
    duration: 0.14,
    ease: EASE_OUT_SMOOTH,
  },
};
