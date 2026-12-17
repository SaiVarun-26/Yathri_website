import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import {
  get,
  onValue,
  ref as dbRef,
  serverTimestamp,
  update as dbUpdate,
} from "firebase/database";
import { httpsCallable } from "firebase/functions";
import { app, auth, database, functions } from "@/lib/firebase";
import { DEFAULT_REGION, isRegionId, type RegionId } from "@/data/regions";
import {
  claimsFromProfile,
  normaliseRole,
  parseClaims,
  type OfficerClaims,
  type OfficerProfile,
} from "./roles";

interface AuthState {
  user: User | null;
  /**
   * Officer claims derived from the users/{uid} profile.
   * The profile is the source of truth for authorization.
   */
  claims: OfficerClaims;
  /** Raw Firebase custom claims from the ID token (for debugging only). */
  rawClaims: Record<string, unknown>;
  /** Officer profile from users/{uid}. */
  profile: OfficerProfile | null;
  profileLoading: boolean;
  /** Last error while reading or creating the profile, if any. */
  profileError: string | null;
  loading: boolean;
  configured: boolean;
  /** Jurisdiction whose data this session may load. Null = no valid jurisdiction. */
  activeRegion: RegionId | null;
  /** True only for super_admin. */
  canSwitchRegion: boolean;
}

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshClaims: () => Promise<OfficerClaims>;
  /** Super Admin only: switch the active region. Ignored for other roles. */
  setActiveRegion: (region: RegionId) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function errorText(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message ?? fallback);
  }
  return fallback;
}

function logFirebaseError(label: string, err: unknown) {
  const e = err as { code?: string; message?: string; details?: unknown; stack?: string } | null;
  console.error(label, {
    code: e?.code ?? null,
    message: e?.message ?? String(err),
    details: e?.details ?? null,
    stack: e?.stack ?? null,
    raw: err,
  });
}

function isCompleteProfile(value: unknown): value is Omit<OfficerProfile, "uid"> {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return !!normaliseRole(record.role);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [rawClaims, setRawClaims] = useState<Record<string, unknown>>({});
  const [profile, setProfile] = useState<OfficerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Super Admin's currently viewed region. Other roles never use this.
  const [superAdminRegion, setSuperAdminRegion] = useState<RegionId>(DEFAULT_REGION);
  const superAdminChose = useRef(false);
  const lastLoginRecorded = useRef<string | null>(null);
  const profileRef = useRef<OfficerProfile | null>(null);
  profileRef.current = profile;
  const ensurePromise = useRef<{ uid: string; promise: Promise<OfficerProfile | null> } | null>(
    null,
  );

  const configured = Boolean(auth);

  // Authorization values come from users/{uid}, not from custom claims.
  const claims = useMemo<OfficerClaims>(() => claimsFromProfile(profile), [profile]);

  const refreshClaims = useCallback(async (): Promise<OfficerClaims> => {
    if (!auth?.currentUser) {
      setRawClaims({});
      return claimsFromProfile(profileRef.current);
    }
    // Force-refresh the ID token so token claims are never stale.
    await auth.currentUser.getIdToken(true);
    const result = await auth.currentUser.getIdTokenResult(true);
    const raw = result.claims as Record<string, unknown>;
    setRawClaims(raw);
    console.info("[auth] token claims:", raw, "parsed:", parseClaims(raw));
    return claimsFromProfile(profileRef.current);
  }, []);

  /**
   * Reads users/{uid} through the ensureOfficerProfile Cloud Function.
   * The function never overwrites a complete profile. If users/{uid} is
   * missing or has no role yet, it creates the complete profile (inferring
   * the first-login jurisdiction from the email) and returns it.
   */
  const loadOrCreateProfile = useCallback((u: User): Promise<OfficerProfile | null> => {
    if (ensurePromise.current?.uid === u.uid) {
      return ensurePromise.current.promise;
    }
    const promise = (async (): Promise<OfficerProfile | null> => {
      if (!functions) {
        setProfileError("Cloud Functions are not configured.");
        return null;
      }
      const path = `users/${u.uid}`;
      console.info("[auth] Calling ensureOfficerProfile", {
        uid: u.uid,
        email: u.email,
        path,
        expectedProfile: {
          active: true,
          email: u.email,
          role: "state_admin | viewer | ...",
          country: "india | srilanka",
          state: "tamilnadu | kerala | karnataka | national",
          district: null,
          department: "Department of Transport",
          designation: "Officer",
          createdAt: "serverTimestamp()",
          lastLogin: "serverTimestamp()",
        },
      });
      try {
        const res = await httpsCallable(functions, "ensureOfficerProfile")();
        const data = (res.data ?? {}) as {
          created?: boolean;
          migratedFrom?: string | null;
          profile?: Omit<OfficerProfile, "uid">;
        };
        console.info("[auth] ensureOfficerProfile result:", data);
        if (data.profile && typeof data.profile === "object") {
          const next: OfficerProfile = { ...data.profile, uid: u.uid };
          setProfile(next);
          setProfileError(null);
          if (data.created) {
            console.info("[auth] Profile created", next);
          } else {
            console.info("[auth] Existing profile loaded", next);
          }
          return next;
        }
        console.error("[auth] ensureOfficerProfile returned no profile:", data);
        setProfileError("ensureOfficerProfile returned no profile");
        return null;
      } catch (err) {
        logFirebaseError("[auth] ensureOfficerProfile FAILED (exact Firebase error):", err);
        const text = errorText(err, "ensureOfficerProfile failed");
        const code = (err as { code?: string } | null)?.code;
        setProfileError(code ? `${code}: ${text}` : text);
        return null;
      }
    })();
    ensurePromise.current = { uid: u.uid, promise };
    promise.finally(() => {
      if (ensurePromise.current?.promise === promise) {
        ensurePromise.current = null;
      }
    });
    return promise;
  }, []);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        console.info("[auth] signed in:", { uid: u.uid, email: u.email });
        try {
          await refreshClaims();
        } catch (err) {
          console.error("[auth] failed to read token claims:", err);
          setRawClaims({});
        }
        setProfileLoading(true);
        await loadOrCreateProfile(u);
        setProfileLoading(false);
      } else {
        setRawClaims({});
        setProfile(null);
        setProfileError(null);
        ensurePromise.current = null;
        lastLoginRecorded.current = null;
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshClaims, loadOrCreateProfile]);

  // Periodic token refresh.
  useEffect(() => {
    if (!auth) return;
    const id = window.setInterval(() => {
      auth?.currentUser?.getIdToken(true).catch(() => undefined);
    }, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  // Subscribe to users/{uid}. If the record is missing or has no role yet,
  // create it through loadOrCreateProfile.
  useEffect(() => {
    const uid = user?.uid;
    if (!database || !uid) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    const db = database;
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        setProfileLoading(false);
      }
    };

    if (!profileRef.current) setProfileLoading(true);

    console.info("[auth] profile listener path:", `users/${uid}`);
    const unsubscribe = onValue(
      dbRef(db, `users/${uid}`),
      (snap) => {
        const path = `users/${uid}`;
        const val = snap.val() as unknown;
        const rawRecord = (val && typeof val === "object" ? val : {}) as Record<string, unknown>;
        console.info("[auth] DB SNAPSHOT", {
          path,
          projectId: app?.options.projectId ?? null,
          databaseURL: app?.options.databaseURL ?? null,
          currentUid: uid,
          currentEmail: user?.email ?? null,
          exists: snap.exists(),
          rawValue: val,
          parsed: {
            role: rawRecord.role ?? null,
            state: rawRecord.state ?? null,
            district: rawRecord.district ?? null,
            country: rawRecord.country ?? null,
            active: rawRecord.active ?? null,
          },
        });
        if (isCompleteProfile(val)) {
          const next: OfficerProfile = { ...val, uid };
          console.info(`[auth] users/${uid}:`, next);
          setProfile(next);
          setProfileError(null);
          done();
          return;
        }
        console.warn(`[auth] users/${uid} is missing or has no role. Creating/loading profile…`);
        void loadOrCreateProfile(user).then((created) => {
          if (!created) {
            setProfile(null);
          }
          done();
        });
      },
      (err) => {
        const text = errorText(err, "Profile read failed");
        console.error(`[auth] read users/${uid} failed:`, text);
        setProfileError(text);
        done();
        setProfile(null);
      },
    );
    const fallback = window.setTimeout(() => {
      if (!settled) {
        setProfileError((prev) => prev ?? `Timed out reading users/${uid}`);
        done();
      }
    }, 15000);
    return () => {
      unsubscribe();
      window.clearTimeout(fallback);
    };
  }, [user, loadOrCreateProfile]);

  // Log the computed authorization values whenever the profile changes.
  useEffect(() => {
    if (!user) return;
    const state = claims.state ?? claims.region ?? null;
    console.info("[auth] authorization values:", {
      uid: user.uid,
      email: user.email,
      tokenClaims: rawClaims,
      profile: profile ? { ...profile } : null,
      computed: {
        role: claims.role ?? null,
        state,
        country: claims.country ?? null,
        district: claims.district ?? null,
        active: profile ? profile.active !== false : null,
      },
    });
  }, [user, rawClaims, profile, claims]);

  // Every login updates ONLY lastLogin. Existing profile fields are never touched.
  useEffect(() => {
    const uid = user?.uid;
    const db = database;
    if (!db || !uid) return;
    if (!profile || !normaliseRole(profile.role) || profile.active === false) return;
    if (lastLoginRecorded.current === uid) return;
    lastLoginRecorded.current = uid;
    const path = `users/${uid}`;
    const run = async () => {
      console.log("Writing lastLogin", { path, value: { lastLogin: "serverTimestamp()" } });
      try {
        await dbUpdate(dbRef(db, path), { lastLogin: serverTimestamp() });
        console.info("[auth] lastLogin write finished at", path);
      } catch (err) {
        logFirebaseError("[auth] lastLogin write FAILED (exact Firebase error):", err);
      }
    };
    void run();
  }, [user, profile]);

  /** Reads users/{uid} from the database after a write and prints the result. */
  const verifyProfileRead = useCallback(async (uid: string, where: string) => {
    if (!database) return null;
    const path = `users/${uid}`;
    try {
      const snap = await get(dbRef(database, path));
      const val = snap.val();
      console.info(`[auth] READ BACK ${path} (${where}):`, {
        exists: snap.exists(),
        value: val,
      });
      if (val == null) {
        console.error(`[auth] snapshot is null: no data at ${path} (wrong path or write did not run)`);
      } else if (!isCompleteProfile(val)) {
        console.error(
          `[auth] snapshot at ${path} has NO role. Keys present:`,
          Object.keys(val as Record<string, unknown>),
        );
      } else {
        console.info(`[auth] snapshot at ${path} has the complete profile.`);
      }
      return val;
    } catch (err) {
      logFirebaseError(`[auth] READ BACK ${path} FAILED (exact Firebase error):`, err);
      return null;
    }
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      if (!auth) throw new Error("Firebase is not configured.");
      lastLoginRecorded.current = null;
      ensurePromise.current = null;
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const uid = credential.user.uid;
      const path = `users/${uid}`;
      console.info("[auth] LOGIN", {
        UID: uid,
        Email: credential.user.email,
        "Path being written": path,
      });
      await credential.user.getIdToken(true);
      await refreshClaims();
      setProfileLoading(true);
      const created = await loadOrCreateProfile(credential.user);
      console.info("[auth] loadOrCreateProfile returned:", created);
      // Immediately read users/{uid} again to verify the write landed.
      await verifyProfileRead(uid, "right after ensureOfficerProfile in login()");
      setProfileLoading(false);
    },
    [refreshClaims, loadOrCreateProfile, verifyProfileRead],
  );

  const logout = useCallback(async () => {
    if (!auth) return;
    superAdminChose.current = false;
    lastLoginRecorded.current = null;
    ensurePromise.current = null;
    await fbSignOut(auth);
    setRawClaims({});
    setProfile(null);
    setProfileError(null);
    setSuperAdminRegion(DEFAULT_REGION);
  }, []);

  /** Super Admin only. Other roles stay locked to their profile jurisdiction. */
  const setActiveRegion = useCallback(
    (next: RegionId) => {
      if (claims.role !== "super_admin" || !isRegionId(next)) return;
      superAdminChose.current = true;
      setSuperAdminRegion(next);
    },
    [claims.role],
  );

  const canSwitchRegion = claims.role === "super_admin";
  const activeRegion: RegionId | null = canSwitchRegion
    ? superAdminRegion
    : claims.region ?? null;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      claims,
      rawClaims,
      profile,
      profileLoading,
      profileError,
      loading,
      configured,
      activeRegion,
      canSwitchRegion,
      login,
      logout,
      refreshClaims,
      setActiveRegion,
    }),
    [
      user,
      claims,
      rawClaims,
      profile,
      profileLoading,
      profileError,
      loading,
      configured,
      activeRegion,
      canSwitchRegion,
      login,
      logout,
      refreshClaims,
      setActiveRegion,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
