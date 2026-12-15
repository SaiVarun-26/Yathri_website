export function AppLoader() {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <p className="text-[11px] font-medium text-muted-foreground">
        Government of Tamil Nadu
      </p>
      <p className="text-[13px] font-medium text-foreground">
        Department of Transport
      </p>
      <p className="mt-6 text-[12.5px] text-muted-foreground">
        Loading Traffic &amp; Mobility Dashboard...
      </p>
      <div
        className="mt-3 h-6 w-6 animate-spin rounded-full border-2 border-border border-t-primary"
        aria-hidden="true"
      />
    </div>
  );
}