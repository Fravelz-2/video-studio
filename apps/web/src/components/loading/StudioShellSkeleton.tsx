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
      className="flex h-dvh min-h-0 flex-col overflow-hidden bg-panel text-foreground"
      aria-busy="true"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <Skeleton className="h-8 w-full shrink-0 rounded-none" />
      <div className="flex min-h-0 flex-1">
        <Skeleton className="w-28 shrink-0 rounded-none border-r border-border" />
        <Skeleton className="w-64 shrink-0 rounded-none border-r border-border" />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            <Skeleton className="min-h-0 flex-1 rounded-none" />
            <Skeleton className="w-72 shrink-0 rounded-none border-l border-border" />
          </div>
          <Skeleton className="h-40 shrink-0 rounded-none border-t border-border" />
        </div>
      </div>
    </div>
  );
}
