import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface StatTileProps {
  label: string;
  value: string | number;
  unit?: string;
  badge?: ReactNode;
  caption?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function StatTile({ label, value, unit, badge, caption, children, className }: StatTileProps) {
  return (
    <div className={cn("rounded-lg border border-border bg-card p-3 shadow-card", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
          {label}
        </p>
        {badge}
      </div>

      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="num text-[26px] font-semibold leading-none tracking-[-0.025em] text-foreground">
          {value}
        </span>
        {unit ? (
          <span className="text-[11px] font-medium text-muted-foreground">{unit}</span>
        ) : null}
      </div>

      {children}

      {caption ? <div className="mt-2">{caption}</div> : null}
    </div>
  );
}
