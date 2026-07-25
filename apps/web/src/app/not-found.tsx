import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "404",
  description: "Página no encontrada.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted">
        Video Studio
      </p>
      <h1 className="text-4xl font-semibold tracking-tight text-foreground">
        404
      </h1>
      <p className="max-w-sm text-sm text-muted">
        Esta página no existe. Los proyectos se abren desde el editor.
      </p>
      <Link
        href="/"
        className="mt-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
      >
        Ir al editor
      </Link>
    </main>
  );
}
