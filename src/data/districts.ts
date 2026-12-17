import { hashString, clamp } from "@/lib/utils";
import { REGION_DISTRICTS } from "./region-districts";
import type { RegionId } from "./regions";
import { PERIODS, type PeriodId } from "./periods";
import type { District, TransitProfileId } from "./types";

interface DistrictSeed {
  trips: number;
  congestion: number;
  speed: number;
  profile: TransitProfileId;
}

/**
 * Aggregated district indicators for the current day.
 * Mirrors `/districts/{id}` in the mobility database.
 */
const SEED: Record<string, DistrictSeed> = {
  chennai: { trips: 512430, congestion: 78, speed: 24, profile: "metro" },
  coimbatore: { trips: 386210, congestion: 71, speed: 27, profile: "metro" },
  tiruchirappalli: { trips: 241880, congestion: 62, speed: 30, profile: "urban" },
  madurai: { trips: 298540, congestion: 66, speed: 29, profile: "urban" },
  salem: { trips: 196420, congestion: 58, speed: 33, profile: "urban" },
  tiruppur: { trips: 176540, congestion: 61, speed: 31, profile: "urban" },
  tirunelveli: { trips: 168930, congestion: 55, speed: 34, profile: "urban" },
  erode: { trips: 154260, congestion: 53, speed: 34, profile: "urban" },
  vellore: { trips: 148720, congestion: 57, speed: 32, profile: "urban" },
  kancheepuram: { trips: 132480, congestion: 56, speed: 33, profile: "urban" },
  chengalpattu: { trips: 121340, congestion: 59, speed: 31, profile: "urban" },
  thanjavur: { trips: 118690, congestion: 51, speed: 35, profile: "regional" },
  tiruvallur: { trips: 112560, congestion: 52, speed: 34, profile: "urban" },
  dindigul: { trips: 104320, congestion: 48, speed: 36, profile: "regional" },
  cuddalore: { trips: 98640, congestion: 47, speed: 36, profile: "regional" },
  tiruvannamalai: { trips: 96820, congestion: 45, speed: 39, profile: "regional" },
  villupuram: { trips: 94780, congestion: 44, speed: 38, profile: "regional" },
  thoothukudi: { trips: 92340, congestion: 46, speed: 38, profile: "regional" },
  virudhunagar: { trips: 88420, congestion: 47, speed: 37, profile: "regional" },
  kanniyakumari: { trips: 86410, congestion: 49, speed: 36, profile: "regional" },
  namakkal: { trips: 82140, congestion: 45, speed: 38, profile: "regional" },
  krishnagiri: { trips: 79360, congestion: 46, speed: 37, profile: "regional" },
  ranipet: { trips: 78960, congestion: 48, speed: 37, profile: "urban" },
  nagapattinam: { trips: 74620, congestion: 41, speed: 40, profile: "regional" },
  theni: { trips: 74910, congestion: 44, speed: 39, profile: "regional" },
  dharmapuri: { trips: 71280, congestion: 40, speed: 41, profile: "regional" },
  karur: { trips: 68950, congestion: 43, speed: 39, profile: "regional" },
  kallakurichi: { trips: 67430, congestion: 41, speed: 40, profile: "regional" },
  pudukkottai: { trips: 64120, congestion: 38, speed: 42, profile: "regional" },
  ramanathapuram: { trips: 61370, congestion: 36, speed: 44, profile: "regional" },
  tenkasi: { trips: 58340, congestion: 36, speed: 43, profile: "regional" },
  sivaganga: { trips: 58240, congestion: 37, speed: 43, profile: "regional" },
  thiruvarur: { trips: 56930, congestion: 35, speed: 44, profile: "regional" },
  tirupathur: { trips: 52180, congestion: 38, speed: 42, profile: "regional" },
  nilgiris: { trips: 46380, congestion: 39, speed: 32, profile: "regional" },
  ariyalur: { trips: 42360, congestion: 34, speed: 45, profile: "regional" },
  perambalur: { trips: 39840, congestion: 33, speed: 46, profile: "regional" },
  mayiladuthurai: { trips: 61800, congestion: 38, speed: 41, profile: "regional" },
};

/** District headquarters, used to anchor generated city density zones. */
export const DISTRICT_CENTRES: Record<string, { lat: number; lng: number }> = {
  chennai: { lat: 13.0827, lng: 80.2707 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  madurai: { lat: 9.9252, lng: 78.1198 },
  tiruchirappalli: { lat: 10.7905, lng: 78.7047 },
  salem: { lat: 11.6643, lng: 78.146 },
  tiruppur: { lat: 11.1085, lng: 77.3411 },
  tirunelveli: { lat: 8.7139, lng: 77.7567 },
  erode: { lat: 11.341, lng: 77.7172 },
  vellore: { lat: 12.9165, lng: 79.1325 },
  kancheepuram: { lat: 12.8342, lng: 79.7036 },
  chengalpattu: { lat: 12.6819, lng: 79.9888 },
  thanjavur: { lat: 10.787, lng: 79.1378 },
  tiruvallur: { lat: 13.1231, lng: 79.9119 },
  dindigul: { lat: 10.3624, lng: 77.9695 },
  cuddalore: { lat: 11.748, lng: 79.7714 },
  tiruvannamalai: { lat: 12.2253, lng: 79.0747 },
  villupuram: { lat: 11.9401, lng: 79.4861 },
  thoothukudi: { lat: 8.7642, lng: 78.1348 },
  virudhunagar: { lat: 9.568, lng: 77.9624 },
  kanniyakumari: { lat: 8.1833, lng: 77.4119 },
  namakkal: { lat: 11.2189, lng: 78.1674 },
  krishnagiri: { lat: 12.5186, lng: 78.2137 },
  ranipet: { lat: 12.9249, lng: 79.3308 },
  nagapattinam: { lat: 10.7658, lng: 79.8449 },
  theni: { lat: 10.0104, lng: 77.4768 },
  dharmapuri: { lat: 12.1211, lng: 78.158 },
  karur: { lat: 10.9601, lng: 78.0766 },
  kallakurichi: { lat: 11.7385, lng: 78.96 },
  pudukkottai: { lat: 10.3833, lng: 78.8001 },
  ramanathapuram: { lat: 9.3639, lng: 78.8395 },
  tenkasi: { lat: 8.9594, lng: 77.3152 },
  sivaganga: { lat: 9.8433, lng: 78.4809 },
  thiruvarur: { lat: 10.7725, lng: 79.6368 },
  tirupathur: { lat: 12.4954, lng: 78.5678 },
  nilgiris: { lat: 11.4064, lng: 76.6932 },
  ariyalur: { lat: 11.1401, lng: 79.0755 },
  perambalur: { lat: 11.2342, lng: 78.88 },
};

/** Share of the day's trips that fall inside each 24-hour window. */
const PERIOD_SHARE: Record<PeriodId, number> = {
  morning: 0.285,
  afternoon: 0.26,
  evening: 0.295,
  night: 0.16,
};

/** Congestion moves around the day-level score. */
const CONGESTION_SHIFT: Record<PeriodId, number> = {
  morning: 5,
  afternoon: -4,
  evening: 7,
  night: -38,
};

function speedForCongestion(congestion: number): number {
  return Math.round(clamp(46 - congestion * 0.28, 12, 62));
}

function buildDistrict(id: string, name: string): District {
  const seed =
    SEED[id] ??
    ({
      trips: 30000 + (hashString(id) % 45000),
      congestion: 30 + (hashString(`${id}-c`) % 22),
      speed: 38,
      profile: "regional",
    } satisfies DistrictSeed);

  // Small, stable district-level variation so the split is not uniform.
  const wobble = ((hashString(id) % 9) - 4) / 1000;
  const shares = PERIODS.map((p) => ({ id: p.id, share: PERIOD_SHARE[p.id] + wobble }));
  const totalShare = shares.reduce((sum, s) => sum + s.share, 0);

  const periods = Object.fromEntries(
    PERIODS.map((p) => {
      const share = (PERIOD_SHARE[p.id] + wobble) / totalShare;
      const congestion = Math.round(
        clamp(seed.congestion + CONGESTION_SHIFT[p.id] + (hashString(`${id}-${p.id}`) % 5) - 2, 8, 96),
      );
      return [
        p.id,
        {
          trips: Math.round(seed.trips * share),
          congestion,
          avgSpeed: speedForCongestion(congestion),
        },
      ];
    }),
  ) as District["periods"];

  return {
    id,
    name,
    tripsToday: seed.trips,
    congestion: seed.congestion,
    avgSpeed: seed.speed,
    transitProfile: seed.profile,
    periods,
  };
}

const regionDistrictCache = new Map<RegionId, District[]>();

/** Districts with daily indicators for ONE region only (built on demand). */
export function districtsForRegion(region: RegionId): District[] {
  const cached = regionDistrictCache.get(region);
  if (cached) return cached;
  const list = (REGION_DISTRICTS[region] ?? []).map((info) => buildDistrict(info.id, info.name));
  list.sort((a, b) => b.tripsToday - a.tripsToday);
  regionDistrictCache.set(region, list);
  return list;
}

export function getDistrictById(region: RegionId, districtId: string): District | null {
  return districtsForRegion(region).find((district) => district.id === districtId) ?? null;
}

export const CHENNAI_DISTRICT = districtsForRegion("tamilnadu").find((d) => d.id === "chennai")!;

export { speedForCongestion };
