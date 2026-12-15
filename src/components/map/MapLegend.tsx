import { HEAT_STOPS } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";

export function HeatLegend() {
  return (
    <div className="w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 shadow-card">
      <p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
        Traffic density
      </p>
      <div className="mt-2 flex items-end justify-between rounded-md bg-secondary/60 px-2 py-1.5">
        {HEAT_STOPS.map((stop) => (
          <div key={stop.label} className="flex w-[46px] flex-col items-center gap-1.5">
            <span
              aria-hidden
              className="rounded-full"
              style={{
                width: stop.size,
                height: stop.size,
                backgroundColor: stop.color,
                opacity: stop.opacity,
              }}
            />
            <span className="text-[8.5px] font-medium leading-none text-muted-foreground">
              {stop.label}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[9px] leading-none text-muted-foreground">
        Anonymous 1 km² aggregation zones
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
