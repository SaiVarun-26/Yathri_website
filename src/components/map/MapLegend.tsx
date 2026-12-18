import { HEAT_STOPS } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";

/** Sample circle diameter (px) for each legend step: size grows with traffic. */
const LEGEND_SIZES = [8, 11, 15, 19, 24];

export function HeatLegend() {
  return (
    <div className="w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 shadow-card">
      <p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">
        Traffic hotspot intensity
      </p>
      <div className="mt-2 grid grid-cols-5 gap-1">
        {HEAT_STOPS.map((stop, index) => (
          <div key={stop.label} className="flex min-w-0 flex-col items-center">
            <div className="flex h-6 items-center justify-center" aria-hidden>
              <span
                className="inline-block rounded-full"
                style={{
                  width: LEGEND_SIZES[index],
                  height: LEGEND_SIZES[index],
                  background: `radial-gradient(circle, ${stop.color} 0%, ${stop.color} 45%, transparent 100%)`,
                }}
              />
            </div>
            <p className="mt-0.5 truncate text-center text-[8px] font-medium leading-none text-muted-foreground">
              {stop.label}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[9px] leading-none text-muted-foreground">
        One circle per locality · larger &amp; darker = more traffic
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
        Click a district to open its traffic view
      </p>
    </div>
  );
}
