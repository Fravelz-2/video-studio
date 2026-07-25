"use client";

import { useThemeStore } from "@/stores/theme-store";
import type { UiTheme } from "@/lib/theme";
import { ClientExportInline } from "@/components/editor/ClientExportDialog";
import { getStudio, useProjectStore } from "@/stores/project-store";

const ASPECT_OPTIONS = [
  {
    aspect: "16:9",
    label: "16:9 Horizontal",
    hint: "YouTube, landscape · 1920×1080",
    w: 1920,
    h: 1080,
  },
  {
    aspect: "9:16",
    label: "9:16 Vertical",
    hint: "Reels, Stories, TikTok · 1080×1920",
    w: 1080,
    h: 1920,
  },
  {
    aspect: "1:1",
    label: "1:1 Cuadrado",
    hint: "Feed cuadrado · 1080×1080",
    w: 1080,
    h: 1080,
  },
  {
    aspect: "4:3",
    label: "4:3 Clásico",
    hint: "Formato clásico · 1440×1080",
    w: 1440,
    h: 1080,
  },
  {
    aspect: "21:9",
    label: "21:9 Ultrawide",
    hint: "Cinemático · 2560×1080",
    w: 2560,
    h: 1080,
  },
] as const;

const SIZE_PRESETS: Array<{
  w: number;
  h: number;
  label: string;
  aspect: string;
}> = [
  { w: 1920, h: 1080, label: "1080p", aspect: "16:9" },
  { w: 1280, h: 720, label: "720p", aspect: "16:9" },
  { w: 1080, h: 1920, label: "1080×1920", aspect: "9:16" },
  { w: 1080, h: 1080, label: "1:1", aspect: "1:1" },
  { w: 3840, h: 2160, label: "4K", aspect: "16:9" },
];

const THEME_OPTIONS: Array<{ id: UiTheme; label: string; hint: string }> = [
  { id: "dark", label: "Oscuro", hint: "Por defecto" },
  { id: "light", label: "Claro", hint: "Paneles claros" },
];

function ThemeSettingsSection() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);

  return (
    <div className="space-y-2 rounded-lg border border-border bg-panel-elevated p-3">
      <p className="text-base font-medium uppercase text-muted">Apariencia</p>
      <p className="text-base text-muted">
        Tema de la interfaz. Solo se cambia aquí; el valor se guarda en este
        navegador.
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setTheme(opt.id)}
            className={`rounded-md border px-2.5 py-2 text-left ${
              theme === opt.id
                ? "border-accent bg-accent-soft text-accent"
                : "border-border text-muted hover:border-muted"
            }`}
          >
            <span className="block text-xs font-medium">{opt.label}</span>
            <span className="mt-0.5 block text-base opacity-80">{opt.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ProjectFormatSection() {
  const project = useProjectStore((s) => s.project);
  const commit = useProjectStore((s) => s.commit);
  const requestSave = useProjectStore((s) => s.requestSave);
  const studio = getStudio(project);

  if (!project) return null;

  function applyFormat(opts: { w: number; h: number; aspect: string }) {
    commit({
      ...project!,
      width: opts.w,
      height: opts.h,
      studio: {
        ...studio,
        look: { ...studio.look, aspectRatio: opts.aspect },
      },
    });
    requestSave();
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-panel-elevated p-3">
      <div>
        <p className="text-base font-medium uppercase text-muted">
          Formato del proyecto
        </p>
        <p className="mt-1 text-base text-muted">
          Resolución y relación de aspecto del lienzo. Actual:{" "}
          <span className="font-mono text-foreground">
            {project.width}×{project.height}
          </span>{" "}
          · {studio.look.aspectRatio}
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-base text-muted">Relación de aspecto</p>
        <div className="grid grid-cols-1 gap-1">
          {ASPECT_OPTIONS.map((opt) => {
            const active = studio.look.aspectRatio === opt.aspect;
            return (
              <button
                key={opt.aspect}
                type="button"
                onClick={() =>
                  applyFormat({ w: opt.w, h: opt.h, aspect: opt.aspect })
                }
                className={`rounded-md border px-2.5 py-2 text-left ${
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border text-muted hover:border-muted hover:text-foreground"
                }`}
              >
                <span className="block text-xs font-medium">{opt.label}</span>
                <span className="mt-0.5 block text-base opacity-80">
                  {opt.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-base text-muted">Resolución</p>
        <div className="grid grid-cols-2 gap-1.5">
          {SIZE_PRESETS.map((p) => {
            const active = project.width === p.w && project.height === p.h;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() =>
                  applyFormat({ w: p.w, h: p.h, aspect: p.aspect })
                }
                className={`rounded-md border px-2 py-1.5 text-left ${
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border text-muted hover:border-muted hover:text-foreground"
                }`}
              >
                <span className="block text-xs font-medium">{p.label}</span>
                <span className="font-mono text-base opacity-80">
                  {p.w}×{p.h}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Theme, project format, and export — mockups live in the Mockups module. */
export function SettingsPanel() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Ajustes</h2>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <ThemeSettingsSection />
        <ProjectFormatSection />
        <ClientExportInline />
      </div>
    </div>
  );
}
