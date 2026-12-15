import { Pause, Play } from "lucide-react";
import { PERIODS } from "@/data/periods";

interface PlaybackControlsProps {
  value: number;
  playing: boolean;
  onToggle: () => void;
  onScrub: (value: number) => void;
}

const TICKS = ["06", "10", "16", "20", "24"];

export function PlaybackControls({ value, playing, onToggle, onScrub }: PlaybackControlsProps) {
  const progress = (value / 4) * 100;

  return (
    <div className="mt-2.5 border-t border-border pt-2.5">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-label={playing ? "Pause traffic playback" : "Play traffic playback"}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-white text-foreground shadow-[0_1px_1px_rgba(16,24,40,0.04)] transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          {playing ? (
            <Pause className="h-3 w-3 fill-current" />
          ) : (
            <Play className="ml-[1px] h-3 w-3 fill-current" />
          )}
        </button>

        <div className="relative flex-1 pt-[3px]">
          <div className="pointer-events-none absolute inset-x-0 top-[7px] h-[3px] rounded-full bg-secondary" />
          <div
            className="pointer-events-none absolute left-0 top-[7px] h-[3px] rounded-full bg-primary transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
          <input
            type="range"
            min={0}
            max={4}
            step={0.01}
            value={value}
            onChange={(event) => onScrub(Number(event.target.value))}
            aria-label="Traffic timeline"
            className="timeline-range relative z-10 w-full"
          />
        </div>
      </div>

      <div className="num mt-1 flex justify-between pl-[38px] text-[9px] font-medium text-muted-foreground">
        {TICKS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>

      <p className="mt-1.5 text-[9.5px] leading-none text-muted-foreground">
        {playing ? "Playing timeline" : `Scrub timeline · ${PERIODS.length} periods`}
      </p>
    </div>
  );
}
