import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Página no encontrada",
  description: "Esta ruta no existe en Video Studio.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background px-6 text-center">
      <Link
        href="/"
        className="inline-flex items-center gap-2.5 text-foreground no-underline"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/logo.svg"
          alt=""
          width={28}
          height={28}
          className="rounded-md"
        />
        <span className="text-sm font-medium tracking-tight">Video Studio</span>
      </Link>
      <h1 className="text-4xl font-semibold tracking-tight text-foreground">
        Página no encontrada
      </h1>
      <p className="max-w-md text-sm leading-relaxed text-muted">
        Esta URL no existe. Abre el editor o consulta la documentación de agentes
        para la API.
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
        >
          Ir al editor
        </Link>
        <Link
          href="/docs"
          className="rounded-md border border-border bg-panel px-4 py-2 text-sm font-medium text-foreground hover:bg-panel-elevated"
        >
          Ver documentación
        </Link>
      </div>
      <p className="text-xs text-muted" aria-hidden="true">
        Error 404
      </p>
    </main>
  );
}
