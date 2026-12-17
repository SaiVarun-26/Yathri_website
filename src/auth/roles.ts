import { normaliseRegion, type RegionId } from "@/data/regions";

/**
 * Government officer hierarchy.
 *
 * Firebase custom claims:
 *   { role: "viewer",         country: "india",   state: "tamilnadu", district: "chennai" }
 *   { role: "district_admin", country: "india",   state: "tamilnadu", district: "chennai" }
 *   { role: "state_admin",    country: "india",   state: "tamilnadu", district: null }
 *   { role: "super_admin" }
 *
 * viewer         read-only inside the assigned jurisdiction
 * district_admin read/write inside the assigned district only
 * state_admin    read/write inside the assigned state/region
 * super_admin    full access: all regions, officers, roles, passwords
 */
export type Role = "viewer" | "district_admin" | "state_admin" | "super_admin";

export const ROLES: Role[] = ["viewer", "district_admin", "state_admin", "super_admin"];

/** Roles whose data access is limited to a jurisdiction. */
export const JURISDICTION_ROLES: Role[] = ["viewer", "district_admin", "state_admin"];

export interface OfficerClaims {
  role?: Role;
  /** "india" or "srilanka" (normalised). */
  country?: "india" | "srilanka";
  /** Region/state id (tamilnadu, kerala, karnataka or srilanka). */
  state?: RegionId;
  /** District id inside the state (for example "chennai"). */
  district?: string;
  /** Derived jurisdiction used for loading data. */
  region?: RegionId;
}

export interface OfficerProfile {
  uid: string;
  name?: string;
  designation?: string;
  department?: string;
  email?: string;
  country?: RegionId | null;
  state?: RegionId | null;
  district?: string | null;
  role?: Role;
  active?: boolean;
  lastLogin?: number | null;
  createdAt?: number | null;
}

export const ROLE_LABELS: Record<Role, string> = {
  viewer: "Viewer",
  district_admin: "District Admin",
  state_admin: "State Admin",
  super_admin: "Super Admin",
};

export const COUNTRY_IDS = ["india", "srilanka"] as const;
export type CountryId = (typeof COUNTRY_IDS)[number];

export function normaliseCountry(value: unknown): CountryId | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "india" || key === "in" || key === "ind") return "india";
  if (key === "srilanka" || key === "lk" || key === "lka" || key === "ceylon") return "srilanka";
  return null;
}

export function countryLabel(value: string | null | undefined): string {
  if (normaliseCountry(value) === "srilanka") return "Sri Lanka";
  if (normaliseCountry(value) === "india") return "India";
  return value ?? "—";
}

/** Accepts the current role names and older claim values. */
export function normaliseRole(value: unknown): Role | undefined {
  if (typeof value !== "string") return undefined;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "viewer" || key === "district_officer") return "viewer";
  if (key === "district_admin") return "district_admin";
  if (key === "state_admin" || key === "admin" || key === "state_officer") return "state_admin";
  if (key === "super_admin" || key === "superadmin") return "super_admin";
  return undefined;
}

/**
 * Builds the officer claim model from the users/{uid} profile.
 * The profile is the source of truth for authorization; custom claims are
 * not required.
 */
export function claimsFromProfile(profile: OfficerProfile | null | undefined): OfficerClaims {
  if (!profile) return {};
  const role = normaliseRole(profile.role);
  if (!role) return {};
  const country = normaliseCountry(profile.country) ?? undefined;
  const state =
    normaliseRegion(profile.state) ??
    (normaliseRegion(profile.country) === "srilanka" ? ("srilanka" as RegionId) : undefined) ??
    undefined;
  const district =
    typeof profile.district === "string" && profile.district.trim() !== ""
      ? profile.district.trim().toLowerCase()
      : undefined;
  const region = state ?? normaliseRegion(profile.country) ?? undefined;
  if (role === "super_admin") {
    return { role, country, district: undefined, region: undefined };
  }
  return { role, country, state: state ?? undefined, district, region };
}

/** Parses raw Firebase custom claims into the officer claim model. */
export function parseClaims(raw: Record<string, unknown>): OfficerClaims {
  const role = normaliseRole(raw.role);
  const country = normaliseCountry(raw.country) ?? undefined;
  // `region` is accepted as a legacy alias for state.
  const state =
    normaliseRegion(raw.state) ?? normaliseRegion(raw.region) ?? normaliseRegion(country) ?? undefined;
  const district =
    typeof raw.district === "string" && raw.district.trim() !== ""
      ? raw.district.trim().toLowerCase()
      : undefined;
  const region = state ?? normaliseRegion(raw.country) ?? undefined;
  return { role, country, state, district, region: role === "super_admin" ? undefined : region };
}

export function hasRole(role: Role | undefined, allowed: Role[]): boolean {
  return !!role && allowed.includes(role);
}

export const PERMISSIONS = {
  /** Read data inside the officer's own jurisdiction. */
  readRegion: ["viewer", "district_admin", "state_admin", "super_admin"] as Role[],
  readDistrict: ["viewer", "district_admin", "state_admin", "super_admin"] as Role[],
  /** Update traffic data / upload heatmaps inside the officer's jurisdiction. */
  writeOperational: ["district_admin", "state_admin", "super_admin"] as Role[],
  uploadDatasets: ["district_admin", "state_admin", "super_admin"] as Role[],
  exportReports: ["viewer", "district_admin", "state_admin", "super_admin"] as Role[],
  /** Officer administration is a Super Admin function. */
  manageOfficers: ["super_admin"] as Role[],
  createOfficers: ["super_admin"] as Role[],
  deleteOfficers: ["super_admin"] as Role[],
  resetPasswords: ["super_admin"] as Role[],
  changeRoles: ["super_admin"] as Role[],
  assignRegions: ["super_admin"] as Role[],
  viewAllRegions: ["super_admin"] as Role[],
  manageSystem: ["super_admin"] as Role[],
} as const;

export function can(role: Role | undefined, key: keyof typeof PERMISSIONS): boolean {
  if (!role) return false;
  return (PERMISSIONS[key] as Role[]).includes(role);
}

/** True when this role may edit the given district inside the given region. */
export function canWriteDistrict(
  claims: OfficerClaims,
  region: RegionId,
  districtId: string,
): boolean {
  if (claims.role === "super_admin") return true;
  if (claims.region !== region) return false;
  if (claims.role === "state_admin") return true;
  if (claims.role === "district_admin") return !!claims.district && claims.district === districtId;
  return false;
}

/** True when the officer's claims lock them to one district. */
export function isDistrictLocked(claims: OfficerClaims): boolean {
  return claims.role !== "super_admin" && !!claims.district;
}
