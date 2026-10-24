import { Skeleton } from "./Skeleton";

type StudioShellSkeletonProps = {
  label?: string;
};

/** Full-viewport skeleton matching StudioShell panel layout. */
export function StudioShellSkeleton({
  label = "Cargando estudio…",
}: StudioShellSkeletonProps) {
  return (
    <div
      className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground"
      aria-busy="true"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <Skeleton className="h-12 w-full shrink-0 rounded-none" />
      <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)] px-[var(--layout-gap)] pb-[var(--layout-gap)] pt-[var(--layout-gap)]">
        <Skeleton className="w-28 shrink-0 rounded-[var(--panel-radius)]" />
        <Skeleton className="w-64 shrink-0 rounded-[var(--panel-radius)]" />
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--layout-gap)]">
          <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)]">
            <Skeleton className="min-h-0 flex-1 rounded-[var(--panel-radius)]" />
            <Skeleton className="w-72 shrink-0 rounded-[var(--panel-radius)]" />
          </div>
          <Skeleton className="h-40 shrink-0 rounded-[var(--panel-radius)]" />
        </div>
      </div>
    </div>
  );
}
