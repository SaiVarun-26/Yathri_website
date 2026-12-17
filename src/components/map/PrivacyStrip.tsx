import { ShieldCheck } from "lucide-react";

export function PrivacyStrip() {
  return (
    <div className="absolute inset-x-0 bottom-0 z-[520] flex h-[30px] items-center justify-between gap-4 border-t border-border bg-white px-3 text-[9.5px] text-muted-foreground">
      <span className="flex min-w-0 items-center gap-1.5">
        <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600" />
        <span className="truncate">
          Aggregated from anonymised trip summaries · k-anonymity ≥ 25 trips per area · no
          individual routes or traces
        </span>
      </span>
      <span className="hidden shrink-0 sm:inline">
        © OpenStreetMap contributors · Boundaries: LGD/NIC Bharatmaps, GCC, OpenCity
      </span>
    </div>
  );
}
