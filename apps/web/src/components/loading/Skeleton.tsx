type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={`animate-pulse rounded-md bg-panel-elevated ${className}`}
    />
  );
}

type SkeletonGridProps = {
  count?: number;
  className?: string;
  itemClassName?: string;
};

/** Simple grid of skeleton cards for project/template lists. */
export function SkeletonGrid({
  count = 6,
  className = "",
  itemClassName = "aspect-video",
}: SkeletonGridProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Cargando"
      className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${className}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={itemClassName} />
      ))}
    </div>
  );
}
