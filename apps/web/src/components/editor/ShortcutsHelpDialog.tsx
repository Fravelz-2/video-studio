"use client";

import { StudioDialog } from "@/components/editor/StudioDialog";
import { shortcutSections } from "@/lib/hotkeys/shortcuts-help";
import { useProjectStore } from "@/stores/project-store";

export function ShortcutsHelpDialog() {
  const open = useProjectStore((s) => s.shortcutsHelpOpen);
  const setOpen = useProjectStore((s) => s.setShortcutsHelpOpen);

  return (
    <StudioDialog
      open={open}
      title="Atajos de teclado"
      onClose={() => setOpen(false)}
      wide
    >
      <div className="space-y-4">
        {shortcutSections.map((section) => (
          <section key={section.title}>
            <h3 className="mb-1 text-base font-medium uppercase tracking-wide text-muted">
              {section.title}
            </h3>
            {section.hint ? (
              <p className="mb-2 text-base text-muted">{section.hint}</p>
            ) : null}
            <ul className="space-y-1.5">
              {section.rows.map((row) => (
                <li
                  key={`${section.title}-${row.keys}`}
                  className="flex items-start justify-between gap-3 text-xs"
                >
                  <span className="text-muted">{row.desc}</span>
                  <span className="shrink-0 font-mono text-base text-foreground">
                    {row.keys.split(" / ").map((part, i) => (
                      <span key={part}>
                        {i > 0 ? (
                          <span className="mx-1 text-muted">/</span>
                        ) : null}
                        <kbd className="rounded border border-border bg-panel-elevated px-1.5 py-0.5">
                          {part.trim()}
                        </kbd>
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-4 border-t border-border pt-3 text-base text-muted">
        Los atajos se ignoran al escribir en campos de texto. Basado en
        hotkeys-js (mismo patrón que WEB-Marcadores).
      </p>
    </StudioDialog>
  );
}
