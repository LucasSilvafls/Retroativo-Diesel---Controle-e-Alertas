'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';

interface AnimatedNumberProps {
  value: number;
  formatter: (val: number) => string;
  duration?: number;
  animateOnMount?: boolean;
  className?: string;
}

export function AnimatedNumber({
  value,
  formatter,
  duration = 520,
  animateOnMount = true,
  className = '',
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState<number>(value);
  const currentRef = useRef<number>(value);
  const hasMountedRef = useRef<boolean>(false);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (prefersReduced) {
      currentRef.current = value;
      hasMountedRef.current = true;
      return;
    }

    const isFirstMount = !hasMountedRef.current;
    hasMountedRef.current = true;

    const from = isFirstMount && animateOnMount ? 0 : currentRef.current;
    const to = value;

    if (Math.abs(to - from) < 0.00001) {
      currentRef.current = to;
      return;
    }

    let startTime: number | null = null;
    const animDuration = isFirstMount ? Math.min(620, duration + 80) : duration;

    const step = (now: number) => {
      if (startTime === null) {
        startTime = now;
      }
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / animDuration);
      // Smooth easeOutQuart curve for crisp, legible progressive count-up
      const eased = 1 - Math.pow(1 - progress, 4);
      const nextVal = from + (to - from) * eased;
      currentRef.current = nextVal;
      setDisplay(nextVal);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        currentRef.current = to;
        setDisplay(to);
      }
    };

    frameRef.current = requestAnimationFrame(step);

    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, [value, duration, animateOnMount, prefersReduced]);

  const renderedValue = prefersReduced ? value : display;

  return (
    <span className={`tabular-nums-strict ${className}`}>
      {formatter(renderedValue)}
    </span>
  );
}
