import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import type { TimeWindowDefinition } from "@/data/periods";
import type { TransitSlice } from "@/data/types";
import { formatPercent } from "@/lib/format";

const MODE_COLORS: Record<string, string> = {
  Bus: "#1D4ED8",
  Metro: "#3B82F6",
  Car: "#93C5FD",
  Bike: "#94A3B8",
  Walk: "#CBD5E1",
};

interface TransitShareCardProps {
  slices: TransitSlice[];
  period: TimeWindowDefinition;
}

export function TransitShareCard({ slices, period }: TransitShareCardProps) {
  const dominant = slices.reduce((best, slice) => (slice.share > best.share ? slice : best), slices[0]);
  const reduceMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div className="rounded-lg border border-border bg-card p-3.5 shadow-card">
      <div className="flex items-baseline justify-between">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
          Transit share
        </p>
        <span className="text-[9.5px] text-muted-foreground">{period.clock}</span>
      </div>

      <div className="mt-1 flex items-center gap-3.5">
        <div className="relative h-[108px] w-[108px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="share"
                nameKey="mode"
                innerRadius={29}
                outerRadius={52}
                paddingAngle={1.5}
                stroke="#ffffff"
                strokeWidth={1.5}
                isAnimationActive={!reduceMotion}
                animationDuration={450}
                animationEasing="ease-out"
              >
                {slices.map((slice) => (
                  <Cell key={slice.mode} fill={MODE_COLORS[slice.mode] ?? "#94A3B8"} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[8.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              {dominant.mode}
            </span>
            <span className="num text-[15px] font-semibold leading-tight text-foreground">
              {formatPercent(dominant.share)}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          {slices.map((slice) => (
            <div
              key={slice.mode}
              className="flex items-center justify-between gap-2 border-b border-border/60 py-[5px] last:border-0"
            >
              <span className="flex items-center gap-1.5 text-[11.5px] text-foreground">
                <span
                  aria-hidden
                  className="h-[7px] w-[7px] rounded-[2px]"
                  style={{ backgroundColor: MODE_COLORS[slice.mode] ?? "#94A3B8" }}
                />
                {slice.mode}
              </span>
              <span className="num text-[11.5px] font-medium tabular-nums text-muted-foreground transition-colors duration-300">
                {formatPercent(slice.share)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
