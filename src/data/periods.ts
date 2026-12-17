export type PeriodId = "morning" | "afternoon" | "evening" | "night";

export interface PeriodDefinition {
  id: PeriodId;
  label: string;
  /** Human window shown in controls. */
  range: string;
  /** 24-hour window used in analytical captions. */
  clock: string;
  /** Compact tick used on the playback timeline. */
  tick: string;
  startHour: number;
}

export const PERIODS: PeriodDefinition[] = [
  { id: "morning", label: "Morning", range: "6 – 10 AM", clock: "06:00 – 10:00", tick: "06", startHour: 6 },
  { id: "afternoon", label: "Afternoon", range: "10 AM – 4 PM", clock: "10:00 – 16:00", tick: "10", startHour: 10 },
  { id: "evening", label: "Evening", range: "4 – 8 PM", clock: "16:00 – 20:00", tick: "16", startHour: 16 },
  { id: "night", label: "Night", range: "8 PM – 6 AM", clock: "20:00 – 06:00", tick: "20", startHour: 20 },
];

export const PERIOD_BY_ID = Object.fromEntries(PERIODS.map((p) => [p.id, p])) as Record<
  PeriodId,
  PeriodDefinition
>;

/** Time windows available for the trip-density heatmap. */
export type HeatWindowId = PeriodId | "last24h" | "last7d";

/** Summary windows that cover a full day or week (not a clock period). */
export type SummaryWindow = "last24h" | "last7d";

export interface TimeWindowDefinition {
  id: HeatWindowId;
  label: string;
  range: string;
  clock: string;
}

export const HEAT_WINDOWS: TimeWindowDefinition[] = [
  ...PERIODS.map(({ id, label, range, clock }) => ({ id, label, range, clock })),
  { id: "last24h", label: "Last 24 Hours", range: "rolling 24 hours", clock: "last 24 h" },
  { id: "last7d", label: "Last 7 Days", range: "rolling 7 days", clock: "last 7 days" },
];

export const HEAT_WINDOW_BY_ID = Object.fromEntries(
  HEAT_WINDOWS.map((window) => [window.id, window]),
) as Record<HeatWindowId, TimeWindowDefinition>;

/** Timeline values run 0 → 4 and wrap, one unit per period. */
export function periodIndexAt(value: number): number {
  return Math.floor(((value % 4) + 4) % 4);
}

export function periodAt(value: number): PeriodDefinition {
  return PERIODS[periodIndexAt(value)];
}
