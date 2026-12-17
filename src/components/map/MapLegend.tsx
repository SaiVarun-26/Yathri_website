import { HEAT_LEGEND_GRADIENT } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";

export function HeatLegend() {
  return (
    <div className="w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 shadow-card">
      <p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
        Traffic density
      </p>
      <div className="mt-2">
        <div
          className="h-2 w-full rounded-sm"
          style={{ background: HEAT_LEGEND_GRADIENT }}
          aria-hidden
        />
        <div className="mt-1 flex justify-between text-[8.5px] font-medium leading-none text-muted-foreground">
          <span>Low</span>
          <span>Medium</span>
          <span>High</span>
          <span>Very high</span>
        </div>
      </div>
      <p className="mt-2 text-[9px] leading-none text-muted-foreground">
        Trip density heatmap · clipped to administrative boundaries
      </p>
    </div>
  );
}

interface StateSummaryProps {
  districtCount: number;
  totalTrips: number;
}

export function StateSummary({ districtCount, totalTrips }: StateSummaryProps) {
  return (
    <div className="pointer-events-none w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 shadow-card">
      <p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
        State view
      </p>
      <p className="mt-1 text-[11.5px] font-medium text-foreground">
        {districtCount} districts · {formatNumber(totalTrips)} trips today
      </p>
      <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
        Select a district to open its city traffic density
      </p>
    </div>
  );
}
