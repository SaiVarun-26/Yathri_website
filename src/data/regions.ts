/**
 * Supported jurisdictions.
 *
 * A user's region comes from the Firebase custom claim `region`
 * (for example "tamilnadu"). Non-super-admin users are locked to that region.
 * Super Admin may switch between regions.
 */
export type RegionId = "tamilnadu" | "kerala" | "karnataka" | "srilanka";

export interface RegionInfo {
  id: RegionId;
  name: string;
  country: string;
}

export const REGIONS: RegionInfo[] = [
  { id: "tamilnadu", name: "Tamil Nadu", country: "India" },
  { id: "kerala", name: "Kerala", country: "India" },
  { id: "karnataka", name: "Karnataka", country: "India" },
  { id: "srilanka", name: "Sri Lanka", country: "Sri Lanka" },
];

export const DEFAULT_REGION: RegionId = "tamilnadu";

export const REGION_BY_ID: Record<RegionId, RegionInfo> = Object.fromEntries(
  REGIONS.map((region) => [region.id, region]),
) as Record<RegionId, RegionInfo>;

export function isRegionId(value: unknown): value is RegionId {
  return typeof value === "string" && value in REGION_BY_ID;
}

/** Normalises a claim value ("Tamil Nadu", "TAMILNADU", "lk", ...) to a region id. */
export function normaliseRegion(value: unknown): RegionId | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "tamilnadu" || key === "tn" || key === "in-tn") return "tamilnadu";
  if (key === "kerala" || key === "kl" || key === "in-kl") return "kerala";
  if (key === "karnataka" || key === "ka" || key === "in-ka") return "karnataka";
  if (key === "srilanka" || key === "lk" || key === "lka") return "srilanka";
  return null;
}

export function regionName(id: RegionId): string {
  return REGION_BY_ID[id]?.name ?? id;
}

/** Realtime Database path under the user's jurisdiction: traffic-data/{region}/{section}. */
export function trafficDataPath(region: RegionId, section: string): string {
  return `traffic-data/${region}/${section}`;
}
