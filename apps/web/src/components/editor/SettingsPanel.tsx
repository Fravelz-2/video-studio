"use client";

import type { ReactNode } from "react";
import { useThemeStore } from "@/stores/theme-store";
import type { UiTheme } from "@/lib/theme";
import { ClientExportInline } from "@/components/editor/ClientExportDialog";
import { EditableNumber } from "@/components/editor/EditableNumber";
import { VariablesPanel } from "@/components/editor/VariablesPanel";
import {
  PROJECT_ASPECT_OPTIONS,
  PROJECT_SIZE_PRESETS,
} from "@/lib/project-format";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  compositionDuration,
  contentDuration,
  MIN_TIMELINE_DURATION_SEC,
  timelineDurationFloor,
} from "@video-studio/core";

const THEME_OPTIONS: Array<{ id: UiTheme; label: string }> = [
  { id: "dark", label: "Oscuro" },
  { id: "light", label: "Claro" },
];

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
      {children}
    </p>
  );
}

function ThemeSettingsSection() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);

  return (
    <section>
      <SectionLabel>Tema</SectionLabel>
      <div
        className="flex rounded-md border border-border p-0.5"
        role="group"
        aria-label="Tema de la interfaz"
      >
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={theme === opt.id}
            onClick={() => setTheme(opt.id)}
            className={`flex-1 rounded px-2 py-1.5 text-xs transition-colors ${
              theme === opt.id
                ? "bg-accent text-white"
                : "text-muted hover:text-foreground"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </section>
  );
}

function ProjectDurationSection() {
  const project = useProjectStore((s) => s.project);
  const setTimelineDurationSec = useProjectStore(
    (s) => s.setTimelineDurationSec,
  );

  if (!project) return null;

  const effective = compositionDuration(project);
  const floor = timelineDurationFloor(project);
  const content = contentDuration(project);
  const contentExtends = content > floor + 1e-3;

  return (
    <section>
      <SectionLabel>Duración</SectionLabel>
      <div className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
        <div className="min-w-0">
          <p className="text-xs text-foreground">Timeline</p>
          <p className="text-[11px] text-muted">
            {contentExtends
              ? `Contenido ${content.toFixed(1)}s · piso ${floor.toFixed(1)}s`
              : "Mínimo editable; el contenido puede alargarla"}
          </p>
        </div>
        <EditableNumber
          value={effective}
          min={MIN_TIMELINE_DURATION_SEC}
          max={3600}
          step={0.1}
          suffix="s"
          display={`${effective.toFixed(1)}s`}
          title="Duración de la composición (clic para editar)"
          onChange={(v) => setTimelineDurationSec(v)}
        />
      </div>
    </section>
  );
}

function ProjectFormatSection() {
  const project = useProjectStore((s) => s.project);
  const applyProjectFormat = useProjectStore((s) => s.applyProjectFormat);
  const studio = getStudio(project);

  if (!project) return null;

  return (
    <section className="space-y-4">
      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <SectionLabel>Formato</SectionLabel>
          <span className="font-mono text-[11px] text-muted">
            {project.width}×{project.height}
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {PROJECT_ASPECT_OPTIONS.map((opt) => {
            const active = studio.look.aspectRatio === opt.aspect;
            return (
              <button
                key={opt.aspect}
                type="button"
                title={opt.hint}
                aria-pressed={active}
                onClick={() =>
                  applyProjectFormat({
                    w: opt.w,
                    h: opt.h,
                    aspect: opt.aspect,
                  })
                }
                className={`rounded-md px-2.5 py-1.5 text-xs ${
                  active
                    ? "bg-accent text-white"
                    : "border border-border text-muted hover:border-muted hover:text-foreground"
                }`}
              >
                {opt.aspect}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <SectionLabel>Resolución</SectionLabel>
        <div className="flex flex-wrap gap-1">
          {PROJECT_SIZE_PRESETS.map((p) => {
            const active = project.width === p.w && project.height === p.h;
            return (
              <button
                key={p.label}
                type="button"
                title={`${p.w}×${p.h}`}
                aria-pressed={active}
                onClick={() =>
                  applyProjectFormat({
                    w: p.w,
                    h: p.h,
                    aspect: p.aspect,
                  })
                }
                className={`rounded-md px-2 py-1 font-mono text-[11px] ${
                  active
                    ? "bg-accent text-white"
                    : "border border-border text-muted hover:border-muted hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Theme, project format, and export — mockups live in the Mockups module. */
export function SettingsPanel() {
  const project = useProjectStore((s) => s.project);

  return (
    <div className="flex h-full min-h-0 flex-col pr-1">
      <div className="mb-3 flex items-center border-b border-border pb-2 pr-8">
        <h2 className="text-sm font-medium">Ajustes</h2>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pb-2">
        {!project ? (
          <p className="rounded-md border border-dashed border-border px-3 py-3 text-base text-muted">
            Abre o crea un proyecto para editar formato, duración y exportación.
          </p>
        ) : null}
        <VariablesPanel />
        <ThemeSettingsSection />
        <ProjectFormatSection />
        <ProjectDurationSection />
        <section>
          <SectionLabel>Exportar</SectionLabel>
          <ClientExportInline compact />
        </section>
      </div>
    </div>
  );
}
