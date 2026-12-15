import { PERIODS, type PeriodDefinition, type PeriodId } from "@/data/periods";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PlaybackControls } from "./PlaybackControls";

interface TimeFilterProps {
  period: PeriodDefinition;
  value: number;
  playing: boolean;
  onSelectPeriod: (period: PeriodId) => void;
  onToggle: () => void;
  onScrub: (value: number) => void;
}

/** Time-of-day selector and playback, floating over the city density map. */
export function TimeFilter({
  period,
  value,
  playing,
  onSelectPeriod,
  onToggle,
  onScrub,
}: TimeFilterProps) {
  return (
    <div className="w-[268px] rounded-lg border border-border bg-white p-2.5 shadow-card">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
          Time of day
        </span>
        <span className="num text-[9.5px] text-muted-foreground">{period.clock}</span>
      </div>

      <Select value={period.id} onValueChange={(next) => onSelectPeriod(next as PeriodId)}>
        <SelectTrigger className="mt-1.5 h-[30px] px-2">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIODS.map((option) => (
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
