type ProgressBarProps = {
  value: number;
  label?: string;
  className?: string;
};

export function ProgressBar({
  value,
  label,
  className = "",
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));

  return (
    <div className={`flex w-full flex-col gap-1.5 ${className}`}>
      {label ? (
        <p className="text-xs text-muted" aria-hidden>
          {label}
        </p>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        aria-label={label ?? "Progreso"}
        className="h-1.5 w-full overflow-hidden rounded-full bg-panel-elevated"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-200 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
