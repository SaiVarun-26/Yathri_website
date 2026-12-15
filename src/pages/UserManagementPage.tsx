import { useEffect, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import { onValue, ref as dbRef } from "firebase/database";
import { sendPasswordResetEmail } from "firebase/auth";
import { app, auth, database } from "@/lib/firebase";
import { useAuth } from "@/auth/AuthContext";
import { ROLES, ROLE_LABELS, type Role } from "@/auth/roles";
import { writeAuditLog } from "@/lib/audit";
import { formatNumber } from "@/lib/utils";

interface UserRecord {
  uid: string;
  email?: string;
  role?: Role;
  districtId?: string;
  state?: string;
  disabled?: boolean;
  lastLogin?: number;
}

export function UserManagementPage() {
  const { user, claims } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("VIEWER");
  const [districtId, setDistrictId] = useState("");
  const [state, setState] = useState("Tamil Nadu");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!database) return;
    const unsub = onValue(dbRef(database, "users"), (snap) => {
      const val = snap.val() as Record<string, UserRecord> | null;
      const list = val
        ? Object.entries(val).map(([uid, v]) => ({ ...v, uid }))
        : [];
      setUsers(list);
    });
    return () => unsub();
  }, []);

  async function createUser() {
    if (!email || !password) {
      setStatus("Email and password required.");
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const functions = getFunctions(app!);
      const fn = httpsCallable(functions, "createUser");
      await fn({ email, password, role, districtId: districtId || null, state });
      await writeAuditLog(
        {
          user: user?.email ?? "unknown",
          role: claims.role ?? "",
          action: "CREATE_USER",
          resource: `users/${email}`,
          newValue: { email, role, districtId, state },
        },
        claims,
        user?.uid ?? null,
      );
      setStatus("User created.");
      setEmail("");
      setPassword("");
      setDistrictId("");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to create user.");
    } finally {
      setBusy(false);
    }
  }

  async function setRoleFor(uid: string, newRole: Role) {
    setBusy(true);
    setStatus(null);
    try {
      const functions = getFunctions(app!);
      const fn = httpsCallable(functions, "setUserRole");
      await fn({ uid, role: newRole });
      await writeAuditLog(
        {
          user: user?.email ?? "unknown",
          role: claims.role ?? "",
          action: "SET_ROLE",
          resource: `users/${uid}`,
          newValue: newRole,
        },
        claims,
        user?.uid ?? null,
      );
      setStatus("Role updated.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to update role.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleDisabled(u: UserRecord) {
    setBusy(true);
    setStatus(null);
    try {
      const functions = getFunctions(app!);
      const fn = httpsCallable(functions, "setUserDisabled");
      await fn({ uid: u.uid, disabled: !u.disabled });
      await writeAuditLog(
        {
          user: user?.email ?? "unknown",
          role: claims.role ?? "",
          action: u.disabled ? "ENABLE_USER" : "DISABLE_USER",
          resource: `users/${u.uid}`,
        },
        claims,
        user?.uid ?? null,
      );
      setStatus("Account updated.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to update account.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(u: UserRecord) {
    if (!u.email || !auth) return;
    try {
      await sendPasswordResetEmail(auth, u.email);
      setStatus(`Password reset email sent to ${u.email}.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to send reset email.");
    }
  }

  return (
    <div className="h-full overflow-auto p-4">
      <h1 className="text-[16px] font-semibold text-foreground">User Management</h1>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Restricted to Super Admin. Changes are audited.
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="rounded-lg border border-border bg-card p-3.5 shadow-card">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Create user
          </h2>
          <div className="mt-3 space-y-2.5">
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/30"
            />
            <input
              type="password"
              placeholder="Temporary password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/30"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px]"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="District ID (for District Officer)"
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/30"
            />
            <input
              type="text"
              placeholder="State"
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/30"
            />
            <button
              type="button"
              disabled={busy}
              onClick={createUser}
              className="h-9 w-full rounded-[4px] border border-primary bg-primary text-[12.5px] font-medium text-primary-foreground disabled:opacity-60"
            >
              Create user
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 shadow-card">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Users ({formatNumber(users.length)})
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">Email</th>
                  <th className="py-1.5 pr-2 font-medium">Role</th>
                  <th className="py-1.5 pr-2 font-medium">District</th>
                  <th className="py-1.5 pr-2 font-medium">Status</th>
                  <th className="py-1.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid} className="border-b border-border/60">
                    <td className="py-1.5 pr-2">{u.email ?? u.uid}</td>
                    <td className="py-1.5 pr-2">
                      <select
                        value={u.role ?? "VIEWER"}
                        onChange={(e) => setRoleFor(u.uid, e.target.value as Role)}
                        className="h-7 rounded-[4px] border border-border bg-white px-1.5 text-[11px]"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">{u.districtId ?? "—"}</td>
                    <td className="py-1.5 pr-2">
                      {u.disabled ? (
                        <span className="text-red-600">Disabled</span>
                      ) : (
                        <span className="text-emerald-600">Active</span>
                      )}
                    </td>
                    <td className="py-1.5">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleDisabled(u)}
                          className="rounded-[4px] border border-border px-2 py-0.5 text-[10.5px] hover:bg-secondary"
                        >
                          {u.disabled ? "Enable" : "Disable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => resetPassword(u)}
                          className="rounded-[4px] border border-border px-2 py-0.5 text-[10.5px] hover:bg-secondary"
                        >
                          Reset PW
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-3 text-center text-muted-foreground">
                      No users.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {status && (
        <p className="mt-3 rounded-[4px] border border-border bg-secondary px-2.5 py-1.5 text-[11px] text-foreground">
          {status}
        </p>
      )}
    </div>
  );
}