import { useCallback, useEffect, useRef, useState } from "react";
import { PERIODS, periodAt, periodIndexAt } from "@/data/periods";

/** Seconds of real time per traffic period during playback. */
const PERIOD_SECONDS = 4.2;

export interface TimelineController {
  /** Continuous position, 0 – 4 (one unit per period, wraps). */
  value: number;
  playing: boolean;
  /** Period nearest to the current position. */
  period: (typeof PERIODS)[number];
  periodIndex: number;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  /** Jump to a period, easing the heatmap into place. */
  seek: (index: number) => void;
  /** Direct scrub from the timeline slider. */
  scrub: (value: number) => void;
}

/**
 * Drives the time filter and the playback timeline. The animation loop only
 * publishes state while it is playing or easing, so an idle dashboard is still.
 */
export function useTimeline(): TimelineController {
  const [value, setValue] = useState(0);
  const [playing, setPlaying] = useState(false);
  const valueRef = useRef(0);
  const targetRef = useRef(0);
  const playingRef = useRef(false);

  useEffect(() => {
    let frame = 0;
    let lastPaint = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.min(0.12, (now - lastPaint) / 1000);

      if (now - lastPaint >= 22) {
        lastPaint = now;

        if (playingRef.current) {
          const next = (valueRef.current + elapsed * (1 / PERIOD_SECONDS)) % 4;
          valueRef.current = next;
          setValue(next);
        } else {
          const diff = targetRef.current - valueRef.current;
          if (Math.abs(diff) > 0.002) {
            const next = valueRef.current + diff * Math.min(1, elapsed * 7);
            valueRef.current = next;
            setValue(next);
          } else if (valueRef.current !== targetRef.current) {
            valueRef.current = targetRef.current;
            setValue(targetRef.current);
          }
        }
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const pause = useCallback(() => {
    playingRef.current = false;
    targetRef.current = valueRef.current;
    setPlaying(false);
  }, []);

  const play = useCallback(() => {
    playingRef.current = true;
    setPlaying(true);
  }, []);

  const toggle = useCallback(() => {
    if (playingRef.current) {
      pause();
    } else {
      play();
    }
  }, [pause, play]);

  const seek = useCallback(
    (index: number) => {
      playingRef.current = false;
      setPlaying(false);
      targetRef.current = index;
    },
    [],
  );

  const scrub = useCallback(
    (next: number) => {
      playingRef.current = false;
      setPlaying(false);
      valueRef.current = next;
      targetRef.current = next;
      setValue(next);
    },
    [],
  );

  return {
    value,
    playing,
    period: periodAt(value),
    periodIndex: periodIndexAt(value),
    play,
    pause,
    toggle,
    seek,
    scrub,
  };
}
