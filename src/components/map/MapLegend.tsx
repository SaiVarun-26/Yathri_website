import { HEAT_STOPS } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";

export function HeatLegend() {
  return (
    <div className="w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 shadow-card">
      <p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
        Locality traffic intensity
      </p>
      <div className="mt-2 grid grid-cols-5 gap-1">
        {HEAT_STOPS.map((stop) => (
          <div key={stop.label} className="min-w-0">
            <div
              className="h-2 w-full rounded-sm"
              style={{ background: stop.color }}
              aria-hidden
            />
            <p className="mt-1 truncate text-center text-[8px] font-medium leading-none text-muted-foreground">
              {stop.label}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[9px] leading-none text-muted-foreground">
        One colour per locality · all trips in the locality combined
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
