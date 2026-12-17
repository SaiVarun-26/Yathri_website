import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { randomBytes } from "crypto";

admin.initializeApp();

/**
 * Government officer hierarchy and jurisdiction claims.
 *
 * Custom claims:
 *   { role: "viewer",         country: "india",   state: "tamilnadu", district: "chennai" }
 *   { role: "district_admin", country: "india",   state: "tamilnadu", district: "chennai" }
 *   { role: "state_admin",    country: "india",   state: "tamilnadu", district: null }
 *   { role: "super_admin" }
 *
 * Officer profiles live at users/{uid}:
 *   name, designation, department, email, country, state, district, role,
 *   lastLogin, active
 *
 * All officer administration is done by an active super_admin.
 */

type Role = "viewer" | "district_admin" | "state_admin" | "super_admin";

const ROLES: Role[] = ["viewer", "district_admin", "state_admin", "super_admin"];
const REGIONS = ["tamilnadu", "kerala", "karnataka", "srilanka"] as const;
type RegionId = (typeof REGIONS)[number];

interface AuthLike {
  uid?: string;
  token?: Record<string, unknown>;
}

function caller(request: { auth?: AuthLike }) {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign-in required.");
  const token = request.auth.token ?? {};
  return {
    uid: request.auth.uid,
    role: typeof token.role === "string" ? token.role : undefined,
  };
}

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as string[]).includes(value);
}

/** Accepts current role names and older claim values (admin, district_officer, ...). */
function normaliseRole(value: unknown): Role | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "viewer" || key === "district_officer") return "viewer";
  if (key === "district_admin") return "district_admin";
  if (key === "state_admin" || key === "admin" || key === "state_officer") return "state_admin";
  if (key === "super_admin" || key === "superadmin") return "super_admin";
  return null;
}

function isRegion(value: unknown): value is RegionId {
  return typeof value === "string" && (REGIONS as readonly string[]).includes(value);
}

function normaliseRegion(value: unknown): RegionId | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "tamilnadu") return "tamilnadu";
  if (key === "kerala") return "kerala";
  if (key === "karnataka") return "karnataka";
  if (key === "srilanka" || key === "lk" || key === "lka") return "srilanka";
  return null;
}

function normaliseDistrict(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  if (!key) return null;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(key)) {
    throw new HttpsError("invalid-argument", "District id is not valid.");
  }
  return key;
}

interface Jurisdiction {
  country: "india" | "srilanka";
  state: RegionId | null;
  district: string | null;
}

/** Builds the stored jurisdiction from role, country, state and district. */
function resolveJurisdiction(
  role: Role,
  country: unknown,
  state: unknown,
  district: unknown,
): Jurisdiction {
  if (role === "super_admin") {
    return { country: "india", state: null, district: null };
  }
  const region =
    normaliseRegion(state) ??
    (normaliseRegion(country) === "srilanka" ? ("srilanka" as RegionId) : null) ??
    normaliseRegion(country);
  if (!region) {
    throw new HttpsError("invalid-argument", "A valid state/region is required for this role.");
  }
  const nextCountry = region === "srilanka" ? "srilanka" : "india";
  const nextState = region === "srilanka" ? null : region;
  let nextDistrict = normaliseDistrict(district);
  if (role === "district_admin") {
    if (!nextDistrict) {
      throw new HttpsError("invalid-argument", "District Admins need an assigned district.");
    }
  } else if (role === "state_admin") {
    nextDistrict = null;
  }
  return { country: nextCountry, state: nextState, district: nextDistrict };
}

function claimsFor(role: Role, jurisdiction: Jurisdiction) {
  if (role === "super_admin") return { role: "super_admin", country: null, state: null, district: null };
  return {
    role,
    country: jurisdiction.country,
    state: jurisdiction.state,
    district: jurisdiction.district,
  };
}

/** Every admin call requires an active super_admin profile at users/{uid}. */
async function assertActiveSuperAdmin(request: { auth?: AuthLike }) {
  const who = caller(request);
  const snap = await admin.database().ref(`users/${who.uid}`).get();
  const profile = snap.val() as { active?: boolean; role?: string } | null;
  if (!profile || profile.active !== true || normaliseRole(profile.role) !== "super_admin") {
    throw new HttpsError("permission-denied", "Account is not an active Super Admin.");
  }
  return who;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

interface OfficerRecord {
  name: string;
  designation: string;
  department: string;
  email: string;
  country: string;
  state: string | null;
  district: string | null;
  role: Role;
  active: boolean;
  lastLogin?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function recordFrom(
  existing: Partial<OfficerRecord> | null,
  role: Role,
  jurisdiction: Jurisdiction,
  email: string,
  extra: Partial<OfficerRecord>,
): OfficerRecord {
  return {
    name: extra.name ?? existing?.name ?? "",
    designation: extra.designation ?? existing?.designation ?? "",
    department: extra.department ?? existing?.department ?? "Department of Transport",
    email,
    country: jurisdiction.country,
    state: jurisdiction.state,
    district: role === "super_admin" ? null : jurisdiction.district,
    role,
    active: extra.active ?? existing?.active ?? true,
    lastLogin: existing?.lastLogin ?? null,
    createdAt: existing?.createdAt ?? admin.database.ServerValue.TIMESTAMP,
  };
}

export const createOfficer = onCall(async (request) => {
  await assertActiveSuperAdmin(request);
  const data = request.data as Record<string, unknown>;
  const email = cleanText(data.email, 200).toLowerCase();
  const password = typeof data.password === "string" ? data.password : "";
  const role = isRole(data.role) ? data.role : null;
  const name = cleanText(data.name, 120);
  const designation = cleanText(data.designation, 120);
  const department = cleanText(data.department, 160) || "Department of Transport";

  if (!email.includes("@") || password.length < 6 || !role) {
    throw new HttpsError(
      "invalid-argument",
      "email, password (6+ characters) and a valid role are required.",
    );
  }
  const jurisdiction = resolveJurisdiction(role, data.country, data.state, data.district);

  const user = await admin.auth().createUser({
    email,
    password,
    disabled: data.active === false,
  });
  await admin.auth().setCustomUserClaims(user.uid, claimsFor(role, jurisdiction));
  const record = recordFrom(null, role, jurisdiction, email, {
    name,
    designation,
    department,
    active: data.active !== false,
  });
  await admin.database().ref(`users/${user.uid}`).set({
    ...record,
    lastLogin: null,
    createdAt: admin.database.ServerValue.TIMESTAMP,
    updatedAt: admin.database.ServerValue.TIMESTAMP,
  });
  return { uid: user.uid };
});

/** Changes role and/or jurisdiction (state, district) of an officer. */
export const updateOfficer = onCall(async (request) => {
  await assertActiveSuperAdmin(request);
  const data = request.data as Record<string, unknown>;
  const uid = cleanText(data.uid, 128);
  const newRole = isRole(data.role) ? data.role : null;
  if (!uid || !newRole) throw new HttpsError("invalid-argument", "uid and a valid role are required.");

  const authUser = await admin.auth().getUser(uid);
  const snap = await admin.database().ref(`users/${uid}`).get();
  const existing = (snap.val() as Partial<OfficerRecord> | null) ?? null;
  const jurisdiction = resolveJurisdiction(
    newRole,
    data.country ?? existing?.country ?? existing?.state,
    data.state ?? existing?.state,
    data.district ?? existing?.district,
  );
  const extra: Partial<OfficerRecord> = {
    active: existing?.active ?? !authUser.disabled,
  };
  if (data.name !== undefined) extra.name = cleanText(data.name, 120);
  if (data.designation !== undefined) extra.designation = cleanText(data.designation, 120);
  if (data.department !== undefined) {
    extra.department = cleanText(data.department, 160) || "Department of Transport";
  }

  await admin.auth().setCustomUserClaims(uid, claimsFor(newRole, jurisdiction));
  const record = recordFrom(existing, newRole, jurisdiction, authUser.email ?? existing?.email ?? "", extra);
  await admin.database().ref(`users/${uid}`).set({
    ...record,
    updatedAt: admin.database.ServerValue.TIMESTAMP,
  });
  return { ok: true };
});

export const setOfficerActive = onCall(async (request) => {
  const who = await assertActiveSuperAdmin(request);
  const data = request.data as Record<string, unknown>;
  const uid = cleanText(data.uid, 128);
  const active = data.active === true;
  if (!uid) throw new HttpsError("invalid-argument", "uid required.");
  if (uid === who.uid && !active) {
    throw new HttpsError("failed-precondition", "You cannot deactivate your own account.");
  }
  const snap = await admin.database().ref(`users/${uid}`).get();
  if (!snap.exists()) throw new HttpsError("not-found", "Officer profile not found.");

  await admin.auth().updateUser(uid, { disabled: !active });
  await admin.database().ref(`users/${uid}`).update({
    active,
    updatedAt: admin.database.ServerValue.TIMESTAMP,
  });
  return { ok: true };
});

/** Generates a new temporary password and returns it once to the Super Admin. */
export const resetOfficerPassword = onCall(async (request) => {
  await assertActiveSuperAdmin(request);
  const uid = cleanText((request.data as Record<string, unknown>).uid, 128);
  if (!uid) throw new HttpsError("invalid-argument", "uid required.");
  const password = `Tmp-${randomBytes(6).toString("base64url")}9a`;
  await admin.auth().updateUser(uid, { password });
  await admin.database().ref(`users/${uid}`).update({
    updatedAt: admin.database.ServerValue.TIMESTAMP,
  });
  return { password };
});

/**
 * First-login jurisdiction mapping from the email address.
 * Example: tamilnadu@test.com -> state_admin, india, tamilnadu.
 * Unknown officer emails get the safe read-only viewer profile.
 */
function inferProfileFromEmail(email: string): {
  role: Role;
  country: "india" | "srilanka";
  state: string;
} {
  const key = email.trim().toLowerCase().split("@")[0].replace(/[^a-z0-9]/g, "");
  if (key.includes("tamilnadu") || key === "tn") {
    return { role: "state_admin", country: "india", state: "tamilnadu" };
  }
  if (key.includes("srilanka") || key.includes("colombo")) {
    return { role: "state_admin", country: "srilanka", state: "national" };
  }
  if (key.includes("kerala")) {
    return { role: "state_admin", country: "india", state: "kerala" };
  }
  if (key.includes("karnataka")) {
    return { role: "state_admin", country: "india", state: "karnataka" };
  }
  return { role: "viewer", country: "india", state: "tamilnadu" };
}

/**
 * Login profile loader.
 *
 * users/{uid} is the source of truth for authorization. This function runs
 * right after sign-in:
 *   - Complete profile (has a valid role): return it unchanged.
 *   - Missing profile, or a record with only lastLogin: create the complete
 *     profile. Source order: old users/{region}/{uid} profile, custom claims
 *     with a valid role, then the email mapping above.
 * Existing profile fields are never overwritten and active=false profiles
 * are never re-activated.
 */
export const ensureOfficerProfile = onCall(async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign-in required.");
  const uid = request.auth.uid;
  const profileRef = admin.database().ref(`users/${uid}`);
  const snap = await profileRef.get();
  const existing = (snap.exists() ? snap.val() : null) as Record<string, unknown> | null;
  if (existing && normaliseRole(existing.role)) {
    return { created: false, migratedFrom: null, profile: existing };
  }

  const raw = (request.auth.token ?? {}) as Record<string, unknown>;
  const authUser = await admin.auth().getUser(uid);
  const email = authUser.email ?? "";
  let record: Record<string, unknown> | null = null;
  let migratedFrom: string | null = null;

  // 1. Old flat profiles that lived under users/{region}/{uid}.
  for (const region of REGIONS) {
    const legacy = await admin.database().ref(`users/${region}/${uid}`).get();
    if (!legacy.exists()) continue;
    const val = legacy.val() as Record<string, unknown>;
    const role = normaliseRole(val.role);
    if (!role) continue;
    const jurisdiction = resolveJurisdiction(
      role,
      val.country ?? val.state ?? region,
      val.state ?? region,
      val.district,
    );
    record = {
      ...recordFrom(null, role, jurisdiction, cleanText(val.email, 200) || email, {
        name: cleanText(val.name, 120),
        designation: cleanText(val.designation, 120),
        department: cleanText(val.department, 160) || "Department of Transport",
        active: val.active !== false,
      }),
      lastLogin: typeof val.lastLogin === "number" ? val.lastLogin : null,
    };
    migratedFrom = `users/${region}/${uid}`;
    break;
  }

  // 2. The account has a valid role in its custom claims.
  if (!record) {
    const role = normaliseRole(raw.role);
    if (role) {
      const jurisdiction = resolveJurisdiction(
        role,
        raw.country ?? raw.region,
        raw.state ?? raw.region,
        raw.district,
      );
      record = {
        ...recordFrom(null, role, jurisdiction, email, {
          name: cleanText(authUser.displayName, 120) || email.split("@")[0] || "Officer",
          department: "Department of Transport",
          active: true,
        }),
        lastLogin: null,
      };
    }
  }

  // 3. First login: infer the jurisdiction from the email address.
  if (!record) {
    const inferred = inferProfileFromEmail(email);
    record = {
      name: cleanText(authUser.displayName, 120) || email.split("@")[0] || "Officer",
      designation: "Officer",
      department: "Department of Transport",
      email,
      country: inferred.country,
      state: inferred.state,
      district: null,
      role: inferred.role,
      active: true,
      lastLogin:
        existing && typeof existing.lastLogin === "number" ? existing.lastLogin : null,
    };
  }

  // Keep an existing lastLogin/createdAt when the record held only lastLogin.
  if (existing) {
    if (typeof existing.lastLogin === "number" && record.lastLogin == null) {
      record.lastLogin = existing.lastLogin;
    }
    if (existing.createdAt != null) record.createdAt = existing.createdAt;
  }

  const complete: Record<string, unknown> = {
    ...record,
    createdAt: record.createdAt ?? admin.database.ServerValue.TIMESTAMP,
    updatedAt: admin.database.ServerValue.TIMESTAMP,
  };
  const path = `users/${uid}`;
  console.log("Writing profile", complete, "path:", path);
  try {
    await profileRef.set(complete);
  } catch (err) {
    console.error("Profile write FAILED at", path, err);
    throw err;
  }
  console.log("Profile write finished at", path);
  const after = await profileRef.get();
  console.log(`READ BACK ${path} snapshot.val():`, after.val());
  return {
    created: true,
    migratedFrom,
    profile: (after.exists() ? after.val() : complete) as Record<string, unknown>,
  };
});

export const deleteOfficer = onCall(async (request) => {
  const who = await assertActiveSuperAdmin(request);
  const uid = cleanText((request.data as Record<string, unknown>).uid, 128);
  if (!uid) throw new HttpsError("invalid-argument", "uid required.");
  if (uid === who.uid) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.");
  }
  await admin.database().ref(`users/${uid}`).remove();
  try {
    await admin.auth().deleteUser(uid);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code !== "auth/user-not-found") throw error;
  }
  return { ok: true };
});
