import { useState, type FormEvent } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Landmark } from "lucide-react";

export function LoginPage() {
  const { login, configured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: { pathname: string } } };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      const target = location.state?.from?.pathname ?? "/";
      navigate(target, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <div className="w-full max-w-[360px] rounded-lg border border-border bg-white p-6 shadow-card">
        <div className="mb-5 flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border bg-secondary text-primary">
            <Landmark strokeWidth={1.6} className="h-[16px] w-[16px]" />
          </div>
          <div className="leading-tight">
            <p className="text-[11px] font-medium text-muted-foreground">Government of Tamil Nadu</p>
            <p className="text-[13px] font-medium text-foreground">Department of Transport</p>
          </div>
        </div>

        <h1 className="text-[18px] font-semibold text-foreground">Officer Login</h1>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Restricted internal system. Authorised personnel only.
        </p>

        {!configured && (
          <p className="mt-3 rounded-[4px] border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
            Firebase is not configured. Set VITE_FIREBASE_* in .env.
          </p>
        )}

        <form onSubmit={onSubmit} className="mt-5 space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/30"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-border bg-white px-2.5 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/30"
            />
          </div>

          {error && (
            <p className="rounded-[4px] border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !configured}
            className="h-9 w-full rounded-[4px] border border-primary bg-primary text-[12.5px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            {submitting ? "Signing in…" : "Sign In"}
          </button>
        </form>

        <p className="mt-4 text-center text-[10.5px] text-muted-foreground">
          Forgot password? Contact your system administrator.
        </p>
      </div>
    </div>
  );
}