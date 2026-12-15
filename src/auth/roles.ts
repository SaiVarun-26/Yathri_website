export type Role = "SUPER_ADMIN" | "STATE_ADMIN" | "DISTRICT_OFFICER" | "VIEWER";

export const ROLES: Role[] = ["SUPER_ADMIN", "STATE_ADMIN", "DISTRICT_OFFICER", "VIEWER"];

export interface UserClaims {
  role?: Role;
  districtId?: string;
  state?: string;
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  STATE_ADMIN: "State Admin",
  DISTRICT_OFFICER: "District Officer",
  VIEWER: "Viewer",
};

export function hasRole(role: Role | undefined, allowed: Role[]): boolean {
  return !!role && allowed.includes(role);
}

export const PERMISSIONS = {
  readState: ["SUPER_ADMIN", "STATE_ADMIN", "DISTRICT_OFFICER", "VIEWER"] as Role[],
  readDistrict: ["SUPER_ADMIN", "STATE_ADMIN", "DISTRICT_OFFICER", "VIEWER"] as Role[],
  writeOperational: ["SUPER_ADMIN", "STATE_ADMIN"] as Role[],
  uploadDatasets: ["SUPER_ADMIN", "STATE_ADMIN"] as Role[],
  manageUsers: ["SUPER_ADMIN"] as Role[],
  manageSystem: ["SUPER_ADMIN"] as Role[],
  exportReports: ["SUPER_ADMIN", "STATE_ADMIN", "DISTRICT_OFFICER", "VIEWER"] as Role[],
  viewAllStates: ["SUPER_ADMIN"] as Role[],
} as const;

export function can(role: Role | undefined, key: keyof typeof PERMISSIONS): boolean {
  if (!role) return false;
  return (PERMISSIONS[key] as Role[]).includes(role);
}