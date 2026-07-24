import { PRESETS } from "@video-studio/core";
import Link from "next/link";

export default function AutomateHomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="font-mono text-xs tracking-[0.2em] text-accent uppercase">
          Video Studio
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Video Studio
        </h1>
        <p className="max-w-xl text-base text-muted">
          Sube un video, elige un preset y deja que el pipeline haga el trabajo.
          El editor timeline llega en fases posteriores.
        </p>
      </header>

      <section
        aria-label="Zona de carga"
        className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-panel px-6 py-16 text-center"
      >
        <p className="text-lg font-medium text-foreground">
          Arrastra un video aquí
        </p>
        <p className="text-sm text-muted">
          Upload real en P2 · Por ahora es el shell de Automate
        </p>
        <button
          type="button"
          disabled
          className="mt-2 rounded-lg bg-accent-soft px-4 py-2 text-sm font-medium text-accent opacity-60"
        >
          Elegir archivo (próximamente)
        </button>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium tracking-wide text-muted uppercase">
          Presets
        </h2>
        <ul className="grid gap-3 sm:grid-cols-1">
          {PRESETS.map((preset) => (
            <li
              key={preset.id}
              className="rounded-lg border border-border bg-panel px-4 py-3"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-foreground">{preset.name}</p>
                  <p className="mt-1 font-mono text-xs text-muted">
                    {preset.steps.map((s) => s.key).join(" → ")}
                  </p>
                </div>
                <button
                  type="button"
                  disabled
                  className="shrink-0 rounded-md border border-border px-3 py-1.5 text-xs text-muted"
                >
                  Procesar
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <footer className="flex flex-wrap gap-4 border-t border-border pt-6 text-sm text-muted">
        <Link className="hover:text-accent" href="/edit/demo">
          Abrir editor (stub)
        </Link>
        <span>Documentación del producto: carpeta docs/ del repo</span>
      </footer>
    </main>
  );
}
