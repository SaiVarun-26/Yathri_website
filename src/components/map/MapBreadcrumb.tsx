import { ArrowLeft, ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import type { District } from "@/data/types";
import { regionName, type RegionId } from "@/data/regions";

interface MapBreadcrumbProps {
  region: RegionId;
  district: District | null;
  localityName: string | null;
  onBack: () => void;
  onBackToDistrict: () => void;
}

const crumbButton =
  "font-medium text-primary transition-colors hover:text-primary/80 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-[3px]";

export function MapBreadcrumb({
  region,
  district,
  localityName,
  onBack,
  onBackToDistrict,
}: MapBreadcrumbProps) {
  return (
    <nav
      aria-label="Map location"
      className="pointer-events-auto flex items-center gap-1.5 rounded-md border border-border bg-white px-2.5 py-[6px] text-[11.5px] shadow-card"
    >
      {district ? (
        <>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 rounded-[4px] border border-border bg-white px-1.5 py-[2px] text-[11px] font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            aria-label="Back to state view"
          >
            <ArrowLeft className="h-3 w-3" strokeWidth={2} />
            Back
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-border" aria-hidden />
          <button type="button" onClick={onBack} className={crumbButton}>
            {regionName(region)}
          </button>
          <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
          {localityName ? (
            <>
              <button type="button" onClick={onBackToDistrict} className={crumbButton}>
                {district.name}
              </button>
              <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
              <motion.span
                key={localityName}
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="flex items-center gap-1.5"
              >
                <span className="font-semibold text-foreground">{localityName}</span>
                <span className="text-[10px] text-muted-foreground">Locality view</span>
              </motion.span>
            </>
          ) : (
            <motion.span
              key={district.id}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="flex items-center gap-1.5"
            >
              <span className="font-semibold text-foreground">{district.name}</span>
              <span className="text-[10px] text-muted-foreground">District view</span>
            </motion.span>
          )}
        </>
      ) : (
        <>
          <span className="font-semibold text-foreground">{regionName(region)}</span>
          <span className="text-[10px] text-muted-foreground">State view</span>
        </>
      )}
    </nav>
  );
}
