import { Spinner } from "./Spinner";

type PageLoaderProps = {
  label?: string;
};

export function PageLoader({ label = "Cargando…" }: PageLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-dvh flex-col items-center justify-center gap-3 bg-background text-muted"
    >
      <Spinner size="lg" />
      <p className="text-sm">{label}</p>
    </div>
  );
}
