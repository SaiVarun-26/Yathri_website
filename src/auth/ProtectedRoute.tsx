import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { can, normaliseRole, ROLES, ROLE_LABELS, type Role } from "./roles";

interface ProtectedRouteProps {
  children: React.ReactNode;
  roles?: Role[];
  permission?: keyof typeof import("./roles").PERMISSIONS;
}

function Notice({
  text,
  details,
  reason,
}: {
  text: string;
  details: string[];
  reason: string;
}) {
  const { logout } = useAuth();
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <div className="w-full max-w-[460px] rounded-lg border border-border bg-white p-6 text-center shadow-card">
        <h1 className="text-[18px] font-semibold text-foreground">Access Denied</h1>
        <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{text}</p>
        <p className="mt-2 rounded-[4px] border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] text-foreground">
          Reason: {reason}
        </p>
        <div className="mt-3 space-y-0.5 text-left text-[10.5px] text-muted-foreground">
          {details.map((line) => (
            <p key={line} className="break-all">
              {line}
            </p>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-5 h-9 rounded-[4px] border border-primary bg-primary px-4 text-[12.5px] font-medium text-primary-foreground"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children, roles, permission }: ProtectedRouteProps) {
  const {
    user,
    claims,
    rawClaims,
    profile,
    profileLoading,
    profileError,
    loading,
    configured,
    activeRegion,
  } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Firebase is not configured. Set VITE_FIREBASE_* variables in .env.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Verifying session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Wait for users/{uid} to load before any authorization decision.
  if (profileLoading && !profile) {
    console.info("[auth] waiting for profile…", { uid: user.uid, email: user.email });
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Verifying session…
      </div>
    );
  }

  const role = claims.role;
  const state = claims.state ?? claims.region ?? null;
  const country = claims.country ?? null;
  const district = claims.district ?? null;
  const active = profile ? profile.active !== false : null;
  const debug = {
    uid: user.uid,
    email: user.email,
    tokenClaims: rawClaims,
    profile,
    computed: { role: role ?? null, state, country, district, active },
  };

  const deny = (reason: string, text: string) => {
    console.info("[auth] authorization FAILED:", reason, debug);
    return (
      <Notice
        text={text}
        reason={reason}
        details={[
          `UID: ${user.uid}`,
          `Email: ${user.email ?? "—"}`,
          `Role: ${role ? ROLE_LABELS[role] : String(profile?.role ?? "none")}`,
          `State: ${state ?? "—"}`,
          `Country: ${country ?? "—"}`,
          `District: ${district ?? "—"}`,
          `Active: ${active === null ? "unknown" : String(active)}`,
        ]}
      />
    );
  };

  // 1. The profile must exist at users/{uid}.
  if (!profile) {
    return deny(
      profileError
        ? `Profile not found at users/${user.uid}: ${profileError}`
        : `Profile not found at users/${user.uid}`,
      "No officer profile exists for this account. Create or update this officer in the admin panel.",
    );
  }

  // 2. Only active == false blocks access.
  if (profile.active === false) {
    return deny("active == false", "Your officer account is deactivated. Contact the Super Admin.");
  }

  // 3. The profile role must be valid.
  const profileRole = normaliseRole(profile.role);
  if (!role || !ROLES.includes(role) || profileRole !== role) {
    return deny(
      `invalid role in users/${user.uid} (role=${JSON.stringify(profile.role ?? null)})`,
      "Your officer profile has no valid role. Ask the Super Admin to assign a role.",
    );
  }

  // 4. Route-level role and permission checks.
  if (roles && !roles.includes(role)) {
    return deny(`role not allowed: ${role}`, "Your role does not have access to this page.");
  }
  if (permission && !can(role, permission)) {
    return deny(`permission denied: ${permission} (role=${role})`, "Your role does not have this permission.");
  }

  // 5. Officers below Super Admin need a valid jurisdiction from the profile.
  if (role !== "super_admin") {
    if (!activeRegion || !claims.region) {
      return deny(
        `profile missing valid state/region (state=${JSON.stringify(profile.state ?? null)}, country=${JSON.stringify(profile.country ?? null)})`,
        "Your officer profile has no assigned state or region. Ask the Super Admin to assign one.",
      );
    }
    if (role === "district_admin" && !claims.district) {
      return deny("district_admin profile missing district", "District Admins need an assigned district.");
    }
  }

  console.info("[auth] authorization PASS:", debug);
  return <>{children}</>;
}
