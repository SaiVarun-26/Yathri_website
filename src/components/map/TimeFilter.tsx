import { HEAT_WINDOWS, type HeatWindowId, type TimeWindowDefinition } from "@/data/periods";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PlaybackControls } from "./PlaybackControls";

interface TimeFilterProps {
  window: TimeWindowDefinition;
  value: number;
  playing: boolean;
  onSelectWindow: (window: HeatWindowId) => void;
  onToggle: () => void;
  onScrub: (value: number) => void;
}

/** Time selector (periods, last 24 hours, last 7 days) and playback. */
export function TimeFilter({
  window: activeWindow,
  value,
  playing,
  onSelectWindow,
  onToggle,
  onScrub,
}: TimeFilterProps) {
  return (
    <div className="w-[268px] rounded-lg border border-border bg-white p-2.5 shadow-card">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
          Time of day
        </span>
        <span className="num text-[9.5px] text-muted-foreground">{activeWindow.clock}</span>
      </div>

      <Select
        value={activeWindow.id}
        onValueChange={(next) => onSelectWindow(next as HeatWindowId)}
      >
        <SelectTrigger className="mt-1.5 h-[30px] px-2">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {HEAT_WINDOWS.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              <span className="flex w-full items-center justify-between gap-6">
                <span className="font-medium">{option.label}</span>
                <span className="text-[10.5px] text-muted-foreground">{option.range}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <PlaybackControls value={value} playing={playing} onToggle={onToggle} onScrub={onScrub} />
    </div>
  );
}
