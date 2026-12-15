import { useNavigate } from "react-router-dom";

export function UnauthorizedPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <div className="w-full max-w-[420px] rounded-lg border border-border bg-white p-6 shadow-card text-center">
        <h1 className="text-[18px] font-semibold text-foreground">Access Denied</h1>
        <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
          You do not have permission to access this section. Contact your system administrator if you
          believe this is an error.
        </p>
        <button
          type="button"
          onClick={() => navigate("/login", { replace: true })}
          className="mt-5 h-9 rounded-[4px] border border-primary bg-primary px-4 text-[12.5px] font-medium text-primary-foreground"
        >
          Return to Login
        </button>
      </div>
    </div>
  );
}