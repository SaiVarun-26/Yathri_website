import { ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import type { GccZoneInfo } from "@/data/chennai-gcc";
import type { District } from "@/data/types";

interface MapBreadcrumbProps {
  district: District | null;
  zone: GccZoneInfo | null;
  ward: number | null;
  onBack: () => void;
  onBackToDistrict: () => void;
  onBackToZone: () => void;
}

const crumbButton =
  "font-medium text-primary transition-colors hover:text-primary/80 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";

export function MapBreadcrumb({
  district,
  zone,
  ward,
  onBack,
  onBackToDistrict,
  onBackToZone,
}: MapBreadcrumbProps) {
  return (
    <nav
      aria-label="Map location"
      className="pointer-events-auto flex items-center gap-1.5 rounded-md border border-border bg-white px-2.5 py-[6px] text-[11.5px] shadow-card"
    >
      {district ? (
        <>
          <button type="button" onClick={onBack} className={crumbButton}>
            Tamil Nadu
          </button>
          <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
          {zone ? (
            <>
              <button type="button" onClick={onBackToDistrict} className={crumbButton}>
                {district.name}
              </button>
              <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
              {ward !== null ? (
                <>
                  <button type="button" onClick={onBackToZone} className={crumbButton}>
                    {zone.zoneId} · {zone.name}
                  </button>
                  <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
                  <motion.span
                    key={`ward-${ward}`}
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="flex items-center gap-1.5"
                  >
                    <span className="font-semibold text-foreground">Ward {ward}</span>
                    <span className="text-[10px] text-muted-foreground">Ward view</span>
                  </motion.span>
                </>
              ) : (
                <motion.span
                  key={`zone-${zone.zoneId}`}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className="flex items-center gap-1.5"
                >
                  <span className="font-semibold text-foreground">
                    Zone {zone.zoneId} · {zone.name}
                  </span>
                  <span className="text-[10px] text-muted-foreground">Zone view</span>
                </motion.span>
              )}
            </>
          ) : (
            <motion.span
              key={district.id}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="flex items-center gap-1.5"
            >
              <span className="font-semibold text-foreground">{district.name}</span>
              <span className="text-[10px] text-muted-foreground">City view</span>
            </motion.span>
          )}
        </>
      ) : (
        <>
          <span className="font-semibold text-foreground">Tamil Nadu</span>
          <span className="text-[10px] text-muted-foreground">State view</span>
        </>
      )}
    </nav>
  );
}
