import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { can, type Role } from "./roles";

interface ProtectedRouteProps {
  children: React.ReactNode;
  roles?: Role[];
  permission?: keyof typeof import("./roles").PERMISSIONS;
}

export function ProtectedRoute({ children, roles, permission }: ProtectedRouteProps) {
  const { user, claims, loading, configured } = useAuth();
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

  const role = claims.role;
  if (roles && !roles.includes(role as Role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  if (permission && !can(role, permission)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}