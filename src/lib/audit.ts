import { push, ref, serverTimestamp, set } from "firebase/database";
import { database } from "./firebase";
import type { OfficerClaims } from "@/auth/roles";
import type { RegionId } from "@/data/regions";

export interface AuditEntry {
  user: string;
  role: string;
  action: string;
  resource: string;
  oldValue?: unknown;
  newValue?: unknown;
}

/**
 * Writes an audit entry under the jurisdiction node
 *   audit_logs/{region}/{pushId}
 * so region admins only see their own region's logs. Super Admin actions are
 * stored under the region they operated on (or "global").
 */
export async function writeAuditLog(
  entry: AuditEntry,
  claims: OfficerClaims,
  uid: string | null,
  activeRegion?: RegionId | null,
) {
  if (!database) return;
  try {
    const region = activeRegion ?? claims.region ?? claims.state ?? "global";
    const logRef = push(ref(database, `audit_logs/${region}`));
    await set(logRef, {
      uid: uid ?? null,
      user: entry.user,
      role: entry.role || claims.role || null,
      region,
      timestamp: serverTimestamp(),
      action: entry.action,
      resource: entry.resource,
      oldValue: entry.oldValue ?? null,
      newValue: entry.newValue ?? null,
    });
  } catch {
    // Audit logging must never block the primary operation.
  }
}
