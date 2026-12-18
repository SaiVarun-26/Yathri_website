import { useEffect, useRef, useState } from "react";

interface AnimatedNumberProps {
  value: number;
  /** Decimal places for the final value (default 0). */
  decimals?: number;
  /** Optional formatter, for example thousand separators. */
  format?: (value: number) => string;
  duration?: number;
  className?: string;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** Smoothly tweens one number when its value changes (300–500 ms). */
export function AnimatedNumber({
  value,
  decimals = 0,
  format,
  duration = 420,
  className,
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = currentRef.current;
    if (from === value) {
      setDisplay(value);
      return;
    }

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }

    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const next = from + (value - from) * easeOutCubic(t);
      setDisplay(next);
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        currentRef.current = value;
        setDisplay(value);
      }
    };
    frameRef.current = requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      currentRef.current = value;
    };
  }, [value, duration]);

  const factor = Math.pow(10, decimals);
  const rounded = Math.round(display * factor) / factor;
  const text = format ? format(rounded) : rounded.toFixed(decimals);

  return <span className={className}>{text}</span>;
}
