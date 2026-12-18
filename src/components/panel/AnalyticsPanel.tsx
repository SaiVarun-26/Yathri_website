import { memo, useMemo, type ReactNode } from "react";
import type { TimeWindowDefinition } from "@/data/periods";
import type { ScopeMetrics } from "@/data/selectors";
import type { RankedArea } from "@/data/types";
import { congestionColor, congestionLabel } from "@/lib/heat";
import { cn, formatNumber, hashString } from "@/lib/utils";
import { AnimatedNumber } from "./AnimatedNumber";
import { StatTile } from "./StatTile";
import { TopAreasCard } from "./TopAreasCard";
import { TransitShareCard } from "./TransitShareCard";

export type PanelScope = "state" | "district" | "city" | "locality";

interface AnalyticsPanelProps {
  metrics: ScopeMetrics;
  ranked: RankedArea[];
  anonymousAreas: boolean;
  scopeName: string;
  period: TimeWindowDefinition;
  scope: PanelScope;
  switching?: boolean;
}

function Trend({ children, tone }: { children: ReactNode; tone: "good" | "bad" }) {
  return (
    <span className={cn("font-medium", tone === "good" ? "text-emerald-600" : "text-red-600")}>
      {children}
    </span>
  );
}

function AnalyticsSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2.5">
      <div className="skeleton h-[98px] w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-2.5">
        <div className="skeleton h-[96px] w-full rounded-lg" />
        <div className="skeleton h-[96px] w-full rounded-lg" />
      </div>
      <div className="skeleton h-[148px] w-full rounded-lg" />
      <div className="skeleton h-[214px] w-full rounded-lg" />
    </div>
  );
}

export const AnalyticsPanel = memo(function AnalyticsPanel({
  metrics,
  ranked,
  anonymousAreas,
  scopeName,
  period,
  scope,
  switching = false,
}: AnalyticsPanelProps) {
  // Stable day-on-day movement for the caption, derived from the scope.
  const trends = useMemo(() => {
    const seed = hashString(`${scopeName}-${period.id}`);
    return {
      trips: 0.9 + ((seed % 42) / 10),
      speed: 0.4 + (((seed >> 3) % 17) / 10),
      congestion: 1 + ((seed >> 5) % 6),
    };
  }, [scopeName, period.id]);

  return (
    <aside className="scroll-thin flex w-full shrink-0 flex-col gap-2.5 lg:h-full lg:w-[352px] lg:overflow-y-auto lg:pr-0.5 xl:w-[392px]">
      <div className="border-b border-border pb-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          Analytics
        </h2>
        <p className="mt-0.5 text-[10.5px] leading-tight text-muted-foreground">
          <span className="font-medium text-foreground">{scopeName}</span> · {period.label} window ·{" "}
          {period.clock}
        </p>
      </div>

      <div className="relative">
        <div
          className={cn(
            "flex flex-col gap-2.5 transition-opacity duration-300 ease-out",
            switching ? "opacity-0" : "opacity-100",
          )}
        >
          <StatTile
            label="Today's Trips"
            value={<AnimatedNumber value={metrics.tripsToday} format={formatNumber} />}
            caption={
              <div className="flex items-end justify-between gap-2 border-t border-border/70 pt-2">
                <span className="text-[10px] text-muted-foreground">
                  <AnimatedNumber value={metrics.trips} format={formatNumber} /> in this window
                </span>
                <span className="text-[10px] text-muted-foreground">
                  <Trend tone="good">{trends.trips.toFixed(1)}%</Trend> vs yesterday
                </span>
              </div>
            }
          />

          <div className="grid grid-cols-2 gap-2.5">
            <StatTile
              label="Average Speed"
              value={<AnimatedNumber value={metrics.avgSpeed} decimals={1} />}
              unit="km/h"
              caption={
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Trend tone="bad">{trends.speed.toFixed(1)} km/h</Trend>
                </p>
              }
            />

            <StatTile
              label="Congestion"
              value={<AnimatedNumber value={metrics.congestion} />}
              unit="/ 100"
              badge={
                <span
                  className="text-[9.5px] font-medium"
                  style={{ color: congestionColor(metrics.congestion) }}
                >
                  {congestionLabel(metrics.congestion)}
                </span>
              }
              caption={
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Trend tone="bad">{trends.congestion} pts</Trend>
                </p>
              }
            >
              <div className="mt-2 h-[3px] w-full overflow-hidden rounded-sm bg-secondary">
                <div
                  className="h-full rounded-sm transition-[width,background-color] duration-500 ease-out"
                  style={{
                    width: `${metrics.congestion}%`,
                    backgroundColor: congestionColor(metrics.congestion),
                  }}
                />
              </div>
            </StatTile>
          </div>

          <TransitShareCard slices={metrics.transit} period={period} />

          <TopAreasCard areas={ranked} anonymous={anonymousAreas} scope={scope} />

          <p className="px-0.5 pb-1 text-[9.5px] leading-relaxed text-muted-foreground">
            Counts rounded to the nearest 10. Areas with fewer than 25 trips are suppressed before
            publication.
          </p>
        </div>

        {switching ? (
          <div className="absolute inset-0">
            <AnalyticsSkeleton />
          </div>
        ) : null}
      </div>
    </aside>
  );
});
