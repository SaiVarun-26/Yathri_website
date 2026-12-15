import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import type { Role, UserClaims } from "./roles";

interface AuthState {
  user: User | null;
  claims: UserClaims;
  loading: boolean;
  configured: boolean;
}

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshClaims: () => Promise<UserClaims>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [claims, setClaims] = useState<UserClaims>({});
  const [loading, setLoading] = useState(true);

  const configured = Boolean(auth);

  const refreshClaims = useCallback(async (): Promise<UserClaims> => {
    if (!auth?.currentUser) {
      setClaims({});
      return {};
    }
    const result = await auth.currentUser.getIdTokenResult(true);
    const next: UserClaims = {
      role: result.claims.role as Role | undefined,
      districtId: result.claims.districtId as string | undefined,
      state: result.claims.state as string | undefined,
    };
    setClaims(next);
    return next;
  }, []);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          await refreshClaims();
        } catch {
          setClaims({});
        }
      } else {
        setClaims({});
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshClaims]);

  // Periodic token refresh.
  useEffect(() => {
    if (!auth) return;
    const id = window.setInterval(() => {
      auth?.currentUser?.getIdToken(true).catch(() => undefined);
    }, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    if (!auth) throw new Error("Firebase is not configured.");
    await signInWithEmailAndPassword(auth, email, password);
    await refreshClaims();
  }, [refreshClaims]);

  const logout = useCallback(async () => {
    if (!auth) return;
    await fbSignOut(auth);
    setClaims({});
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, claims, loading, configured, login, logout, refreshClaims }),
    [user, claims, loading, configured, login, logout, refreshClaims],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}