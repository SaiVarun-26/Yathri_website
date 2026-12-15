import { push, ref, serverTimestamp, set } from "firebase/database";
import { database } from "./firebase";
import type { UserClaims } from "@/auth/roles";

export interface AuditEntry {
  user: string;
  role: string;
  action: string;
  resource: string;
  oldValue?: unknown;
  newValue?: unknown;
}

export async function writeAuditLog(entry: AuditEntry, claims: UserClaims, uid: string | null) {
  if (!database) return;
  try {
    const logRef = push(ref(database, "audit_logs"));
    await set(logRef, {
      uid: uid ?? null,
      user: entry.user,
      role: entry.role || claims.role || null,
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