import type { RankedArea } from "@/data/types";
import { congestionColor } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";
import { AnimatedNumber } from "./AnimatedNumber";
import type { PanelScope } from "./AnalyticsPanel";

interface TopAreasCardProps {
  areas: RankedArea[];
  anonymous: boolean;
  scope: PanelScope;
}

export function TopAreasCard({ areas, anonymous, scope }: TopAreasCardProps) {
  const heading =
    scope === "state"
      ? "Top congested districts"
      : anonymous
        ? "Top congested zones"
        : "Top congested areas";

  return (
    <div className="rounded-lg border border-border bg-card shadow-card">
      <div className="flex items-baseline justify-between px-3.5 pt-3.5">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
          {heading}
        </p>
        <span className="text-[9px] text-muted-foreground">Score / 100</span>
      </div>

      {areas.length === 0 ? (
        <p className="px-3.5 pb-3.5 pt-2 text-[10.5px] leading-snug text-muted-foreground">
          Locality data is not available for this district.
        </p>
      ) : (
        <ul className="px-3.5 pb-2 pt-1.5">
          {areas.map((area, index) => (
            <li
              key={area.id}
              className="flex items-center gap-2.5 border-b border-border/60 py-[7px] last:border-0"
            >
              <span className="num w-3 shrink-0 text-[10px] font-medium text-muted-foreground">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[12px] font-medium leading-tight text-foreground">
                    {area.name}
                  </span>
                  <span className="num shrink-0 text-[11.5px] font-semibold text-foreground">
                    <AnimatedNumber value={area.congestion} duration={420} />
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-[3px] flex-1 overflow-hidden rounded-sm bg-secondary">
                    <div
                      className="h-full rounded-sm transition-[width,background-color] duration-500 ease-out"
                      style={{
                        width: `${area.congestion}%`,
                        backgroundColor: congestionColor(area.congestion),
                      }}
                    />
                  </div>
                  <span className="num shrink-0 text-[9.5px] text-muted-foreground">
                    {formatNumber(area.trips)} trips
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
