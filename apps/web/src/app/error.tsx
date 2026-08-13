"use client";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <h1 className="text-lg font-semibold text-foreground">Algo salió mal</h1>
      <p className="max-w-md text-sm text-muted">
        {error.message || "Error inesperado en el editor."}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="rounded bg-accent px-3 py-1.5 text-sm text-white"
      >
        Reintentar
      </button>
    </main>
  );
}
