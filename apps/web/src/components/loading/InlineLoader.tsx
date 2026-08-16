import { Spinner } from "./Spinner";

type InlineLoaderProps = {
  label?: string;
  className?: string;
  /** Spinner only, for buttons / compact overlays */
  compact?: boolean;
  size?: "sm" | "md";
};

export function InlineLoader({
  label = "Cargando…",
  className = "",
  compact = false,
  size = "sm",
}: InlineLoaderProps) {
  if (compact) {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`inline-flex items-center gap-1.5 ${className}`}
      >
        <Spinner size={size} />
        {label ? <span>{label}</span> : null}
      </span>
    );
  }

  return (
    <p
      role="status"
      aria-live="polite"
      className={`flex items-center gap-2 text-base text-muted ${className}`}
    >
      <Spinner size={size} />
      <span>{label}</span>
    </p>
  );
}
