import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { onValue, ref as dbRef } from "firebase/database";
import { FirebaseError } from "firebase/app";
import { httpsCallable } from "firebase/functions";
import { database, functions } from "@/lib/firebase";
import { useAuth } from "@/auth/AuthContext";
import {
  ROLE_LABELS,
  ROLES,
  countryLabel,
  type OfficerProfile,
  type Role,
} from "@/auth/roles";
import { districtsForRegion } from "@/data/districts";
import { REGIONS, type RegionId } from "@/data/regions";
import { AppHeader } from "@/components/layout/AppHeader";
import { writeAuditLog } from "@/lib/audit";

const callFn = (name: string, data: Record<string, unknown>) => {
  if (!functions) throw new Error("Firebase Functions is not configured.");
  return httpsCallable(functions, name)(data);
};

function regionOfOfficer(officer: OfficerProfile): RegionId {
  if (officer.state && REGIONS.some((region) => region.id === officer.state)) {
    return officer.state as RegionId;
  }
  if (officer.country === "srilanka") return "srilanka";
  return "tamilnadu";
}

function formatLastLogin(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(value).toLocaleString();
  }
  return "Never";
}

/**
 * Super Admin admin panel for government officers.
 *
 * Reads the flat officer register users/{uid}. Supports create, search,
 * change role/state/district, enable/disable, reset password and delete.
 * All writes go through Cloud Functions, which update Firebase Auth claims
 * and the officer profile together.
 */
export function UserManagementPage() {
  const { user, claims } = useAuth();

  const [officers, setOfficers] = useState<OfficerProfile[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // Create form.
  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [department, setDepartment] = useState("Department of Transport");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [region, setRegion] = useState<RegionId>("tamilnadu");
  const [district, setDistrict] = useState("");

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!database) {
      setLoadError("Firebase is not configured.");
      return;
    }
    const unsubscribe = onValue(
      dbRef(database, "users"),
      (snap) => {
        setLoadError(null);
        const val = snap.val() as Record<string, Omit<OfficerProfile, "uid">> | null;
        const rows: OfficerProfile[] = [];
        if (val && typeof val === "object") {
          for (const [uid, record] of Object.entries(val)) {
            if (record && typeof record === "object") rows.push({ ...record, uid });
          }
        }
        rows.sort((a, b) => (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? ""));
        setOfficers(rows);
      },
      () => {
        setOfficers([]);
        setLoadError("You do not have access to the officer register.");
      },
    );
    return () => unsubscribe();
  }, []);

  const districtOptions = useMemo(() => districtsForRegion(region), [region]);

  // Keep the district valid for the chosen state.
  useEffect(() => {
    if (role === "super_admin" || role === "state_admin") {
      setDistrict("");
      return;
    }
    setDistrict((current) =>
      districtOptions.some((item) => item.id === current) ? current : "",
    );
  }, [role, districtOptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return officers;
    return officers.filter((officer) => {
      const haystack = [
        officer.name,
        officer.email,
        officer.designation,
        officer.department,
        officer.role,
        officer.state,
        officer.district,
        officer.uid,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [officers, search]);

  function reportError(err: unknown) {
    const text =
      err instanceof FirebaseError || err instanceof Error ? err.message : "Request failed.";
    setError(text.replace(/^.*\/\s*/, ""));
    setMessage(null);
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (role !== "super_admin" && role !== "state_admin" && !district) {
      setError("Select a district.");
      setMessage(null);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await callFn("createOfficer", {
        name,
        designation,
        department,
        email,
        password,
        role,
        country: region === "srilanka" ? "srilanka" : "india",
        state: region,
        district: role === "district_admin" || role === "viewer" ? district || null : null,
      });
      await writeAuditLog(
        {
          user: user?.email ?? user?.uid ?? "unknown",
          role: claims.role ?? "",
          action: "create_officer",
          resource: `users/${email}`,
          newValue: { email, role, region, district: district || null },
        },
        claims,
        user?.uid ?? null,
        region,
      );
      setMessage(`Officer ${email} created.`);
      setName("");
      setDesignation("");
      setEmail("");
      setPassword("");
      setDistrict("");
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssign(officer: OfficerProfile, patch: Partial<OfficerProfile>) {
    const nextRole = (patch.role ?? officer.role ?? "viewer") as Role;
    const nextRegion =
      (patch.state as RegionId | null | undefined) ?? regionOfOfficer(officer);
    let nextDistrict = patch.district !== undefined ? patch.district : officer.district ?? null;
    if (nextRole === "super_admin" || nextRole === "state_admin") nextDistrict = null;
    if (nextRole === "district_admin" && !nextDistrict) {
      setError("District Admin needs a district.");
      setMessage(null);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await callFn("updateOfficer", {
        uid: officer.uid,
        role: nextRole,
        country: nextRegion === "srilanka" ? "srilanka" : "india",
        state: nextRegion,
        district: nextDistrict,
      });
      await writeAuditLog(
        {
          user: user?.email ?? user?.uid ?? "unknown",
          role: claims.role ?? "",
          action: "update_officer",
          resource: `users/${officer.uid}`,
          oldValue: { role: officer.role, state: officer.state, district: officer.district },
          newValue: { role: nextRole, state: nextRegion, district: nextDistrict },
        },
        claims,
        user?.uid ?? null,
        nextRegion,
      );
      setMessage(`Updated ${officer.name || officer.email || officer.uid}.`);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(officer: OfficerProfile) {
    const active = !officer.active;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await callFn("setOfficerActive", { uid: officer.uid, active });
      await writeAuditLog(
        {
          user: user?.email ?? user?.uid ?? "unknown",
          role: claims.role ?? "",
          action: active ? "enable_officer" : "disable_officer",
          resource: `users/${officer.uid}`,
          oldValue: { active: Boolean(officer.active) },
          newValue: { active },
        },
        claims,
        user?.uid ?? null,
        regionOfOfficer(officer),
      );
      setMessage(
        `${officer.name || officer.email || officer.uid} ${active ? "enabled" : "deactivated"}.`,
      );
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(officer: OfficerProfile) {
    if (
      !window.confirm(
        `Reset the password for ${officer.email ?? officer.uid}? A new temporary password is generated.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await callFn("resetOfficerPassword", { uid: officer.uid });
      const newPassword = (result.data as { password?: string })?.password ?? "";
      await writeAuditLog(
        {
          user: user?.email ?? user?.uid ?? "unknown",
          role: claims.role ?? "",
          action: "reset_password",
          resource: `users/${officer.uid}`,
        },
        claims,
        user?.uid ?? null,
        regionOfOfficer(officer),
      );
      setMessage(
        `Temporary password for ${officer.email ?? officer.uid}: ${newPassword} (share it once; it is not shown again)`,
      );
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(officer: OfficerProfile) {
    if (
      !window.confirm(
        `Delete officer ${officer.name || officer.email || officer.uid}? This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await callFn("deleteOfficer", { uid: officer.uid });
      await writeAuditLog(
        {
          user: user?.email ?? user?.uid ?? "unknown",
          role: claims.role ?? "",
          action: "delete_officer",
          resource: `users/${officer.uid}`,
          oldValue: { email: officer.email, role: officer.role, state: officer.state },
        },
        claims,
        user?.uid ?? null,
        regionOfOfficer(officer),
      );
      setMessage(`Officer ${officer.name || officer.email || officer.uid} deleted.`);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <AppHeader updatedAt={Date.now()} regionName="India" />

      <div className="flex items-center justify-between border-b border-border bg-white px-5 py-1.5 text-[11px] text-muted-foreground">
        <span>
          Officer administration ·{" "}
          <span className="font-medium text-foreground">All jurisdictions</span>
        </span>
        <Link to="/dashboard" className="font-medium text-primary underline-offset-2 hover:underline">
          Back to dashboard
        </Link>
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 overflow-y-auto px-5 py-5">
        <section className="rounded-[6px] border border-border bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold">Create officer</h2>
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              Full name
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="h-8 rounded-[4px] border border-border px-2 text-xs text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              Designation
              <input
                value={designation}
                onChange={(event) => setDesignation(event.target.value)}
                placeholder="Deputy Transport Officer"
                className="h-8 rounded-[4px] border border-border px-2 text-xs text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              Department
              <input
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
                className="h-8 rounded-[4px] border border-border px-2 text-xs text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-8 rounded-[4px] border border-border px-2 text-xs text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              Password
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-8 rounded-[4px] border border-border px-2 text-xs text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              Role
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as Role)}
                className="h-8 rounded-[4px] border border-border bg-white px-2 text-xs text-foreground"
              >
                {ROLES.map((item) => (
                  <option key={item} value={item}>
                    {ROLE_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              State / Region
              <select
                value={region}
                onChange={(event) => setRegion(event.target.value as RegionId)}
                disabled={role === "super_admin"}
                className="h-8 rounded-[4px] border border-border bg-white px-2 text-xs text-foreground disabled:bg-muted"
              >
                {REGIONS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              District
              <select
                value={district}
                onChange={(event) => setDistrict(event.target.value)}
                disabled={role === "super_admin" || role === "state_admin"}
                className="h-8 rounded-[4px] border border-border bg-white px-2 text-xs text-foreground disabled:bg-muted"
              >
                <option value="">
                  {role === "district_admin" ? "Select district" : "— (optional)"}
                </option>
                {districtOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end lg:col-span-4">
              <button
                type="submit"
                disabled={busy}
                className="h-8 rounded-[4px] bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-60"
              >
                Create officer
              </button>
            </div>
          </form>
          {role === "super_admin" ? (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Super Admin has full access to every state and country.
            </p>
          ) : null}
          {error ? <p className="mt-3 text-xs text-destructive">{error}</p> : null}
          {message ? (
            <p className="mt-3 break-all text-xs text-emerald-700">{message}</p>
          ) : null}
        </section>

        <section className="mt-5 rounded-[6px] border border-border bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Officers ({officers.length})</h2>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email, department, district…"
              aria-label="Search officers"
              className="h-8 w-full rounded-[4px] border border-border px-2 text-xs text-foreground sm:w-72"
            />
          </div>

          {loadError ? (
            <p className="text-xs text-destructive">{loadError}</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {officers.length === 0 ? "No officers yet." : "No officers match your search."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Officer</th>
                    <th className="py-2 pr-3 font-medium">Department</th>
                    <th className="py-2 pr-3 font-medium">Role</th>
                    <th className="py-2 pr-3 font-medium">State / District</th>
                    <th className="py-2 pr-3 font-medium">Last login</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((officer) => {
                    const officerRole = (officer.role ?? "viewer") as Role;
                    const officerRegion = regionOfOfficer(officer);
                    const officerDistricts = districtsForRegion(officerRegion);
                    const isSelf = officer.uid === user?.uid;
                    return (
                      <tr key={officer.uid} className="border-b border-border/60 align-top">
                        <td className="py-2 pr-3">
                          <div className="font-medium text-foreground">{officer.name || "—"}</div>
                          <div className="text-muted-foreground">{officer.email ?? officer.uid}</div>
                        </td>
                        <td className="py-2 pr-3">
                          <div>{officer.designation || "—"}</div>
                          <div className="text-muted-foreground">
                            {officer.department || "—"}
                          </div>
                        </td>
                        <td className="py-2 pr-3">
                          <select
                            value={officerRole}
                            disabled={busy || isSelf}
                            aria-label={`Role for ${officer.email ?? officer.uid}`}
                            onChange={(event) =>
                              handleAssign(officer, { role: event.target.value as Role })
                            }
                            className="h-7 rounded-[4px] border border-border bg-white px-1.5 text-xs disabled:bg-muted"
                          >
                            {ROLES.map((item) => (
                              <option key={item} value={item}>
                                {ROLE_LABELS[item]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-3">
                          {officerRole === "super_admin" ? (
                            <span className="text-muted-foreground">All regions</span>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              <select
                                value={officerRegion}
                                disabled={busy || isSelf}
                                aria-label={`State for ${officer.email ?? officer.uid}`}
                                onChange={(event) =>
                                  handleAssign(officer, {
                                    state: event.target.value as RegionId,
                                    district: null,
                                  })
                                }
                                className="h-7 rounded-[4px] border border-border bg-white px-1.5 text-xs disabled:bg-muted"
                              >
                                {REGIONS.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.name}
                                  </option>
                                ))}
                              </select>
                              {officerRole === "state_admin" ? (
                                <span className="text-muted-foreground">
                                  {countryLabel(officerRegion === "srilanka" ? "srilanka" : "india")}{" "}
                                  · whole state
                                </span>
                              ) : (
                                <select
                                  value={officer.district ?? ""}
                                  disabled={busy || isSelf}
                                  aria-label={`District for ${officer.email ?? officer.uid}`}
                                  onChange={(event) =>
                                    handleAssign(officer, {
                                      district: event.target.value || null,
                                    })
                                  }
                                  className="h-7 rounded-[4px] border border-border bg-white px-1.5 text-xs disabled:bg-muted"
                                >
                                  <option value="">— district (optional)</option>
                                  {officerDistricts.map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {item.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2 pr-3">{formatLastLogin(officer.lastLogin)}</td>
                        <td className="py-2 pr-3">
                          <span className={officer.active ? "text-emerald-700" : "text-destructive"}>
                            {officer.active ? "Active" : "Deactivated"}
                          </span>
                        </td>
                        <td className="py-2">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() => handleToggleActive(officer)}
                              className="rounded-[4px] border border-border px-2 py-1 text-[11px] hover:bg-muted disabled:opacity-60"
                            >
                              {officer.active ? "Deactivate" : "Activate"}
                            </button>
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() => handleResetPassword(officer)}
                              className="rounded-[4px] border border-border px-2 py-1 text-[11px] hover:bg-muted disabled:opacity-60"
                            >
                              Reset password
                            </button>
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() => handleDelete(officer)}
                              className="rounded-[4px] border border-destructive/40 px-2 py-1 text-[11px] text-destructive hover:bg-destructive/10 disabled:opacity-60"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
