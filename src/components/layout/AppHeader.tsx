import { memo } from "react";
import { Landmark } from "lucide-react";

interface AppHeaderProps {
  updatedAt: number;
  /** Active jurisdiction; Tamil Nadu keeps the original header text. */
  regionName?: string;
}

export const AppHeader = memo(function AppHeader({ updatedAt, regionName }: AppHeaderProps) {
  const updated = new Date(updatedAt);
  const dateLabel = updated.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const timeLabel = updated.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });

  return (
    <header className="relative z-[600] flex h-[64px] shrink-0 items-center justify-between gap-6 border-b border-border bg-white px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-border bg-secondary text-primary">
          <Landmark strokeWidth={1.6} className="h-[16px] w-[16px]" />
        </div>
        <div className="min-w-0 leading-tight">
          <p className="text-[11px] font-medium text-muted-foreground">
            Government of {regionName ?? "Tamil Nadu"}
          </p>
          <p className="text-[15px] font-medium text-foreground">
            Department of Transport
          </p>
          <h1 className="text-[18px] font-semibold leading-[1.15] tracking-[-0.01em] text-foreground">
            Traffic & Mobility Dashboard
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-6 text-right leading-tight">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            System status
          </p>
          <p className="mt-0.5 flex items-center justify-end gap-1.5 text-[12px] text-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Online
          </p>
        </div>

        <div className="h-8 w-px bg-border" />

        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Database
          </p>
          <p className="mt-0.5 text-[12px] text-foreground">Connected</p>
        </div>

        <div className="h-8 w-px bg-border" />

        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Last updated
          </p>
          <p className="mt-0.5 text-[12px] text-foreground">{dateLabel}</p>
          <p className="text-[11px] text-muted-foreground">{timeLabel} IST</p>
        </div>
      </div>
    </header>
  );
});