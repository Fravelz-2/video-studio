"use client";

import { shortcutSections } from "@/lib/hotkeys/shortcuts-help";
import { useProjectStore } from "@/stores/project-store";

export function ShortcutsHelpDialog() {
  const open = useProjectStore((s) => s.shortcutsHelpOpen);
  const setOpen = useProjectStore((s) => s.setShortcutsHelpOpen);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/60 p-4"
      role="presentation"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className="max-h-[85vh] w-full max-w-lg cursor-default overflow-y-auto rounded-lg border border-border bg-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id="shortcuts-title" className="text-sm font-semibold">
            Atajos de teclado
          </h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            Esc
          </button>
        </div>
        <div className="space-y-4 p-4">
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
        <p className="border-t border-border px-4 py-2 text-base text-muted">
          Los atajos se ignoran al escribir en campos de texto. Basado en
          hotkeys-js (mismo patrón que WEB-Marcadores).
        </p>
      </div>
    </div>
  );
}
