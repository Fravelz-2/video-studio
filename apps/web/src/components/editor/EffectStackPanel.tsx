"use client";

import {
  EFFECT_CATALOG,
  EFFECT_CATEGORIES,
  normalizeEffectStack,
} from "@video-studio/core";
import type { Clip } from "@video-studio/core";
import { useProjectStore } from "@/stores/project-store";

type Props = { clip: Clip };

export function EffectStackPanel({ clip }: Props) {
  const addEffectFromCatalog = useProjectStore((s) => s.addEffectFromCatalog);
  const toggleSelectedEffect = useProjectStore((s) => s.toggleSelectedEffect);
  const removeSelectedEffect = useProjectStore((s) => s.removeSelectedEffect);
  const reorderSelectedEffects = useProjectStore(
    (s) => s.reorderSelectedEffects,
  );
  const stack = normalizeEffectStack(clip.effects);

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-xs font-medium">Stack de efectos</p>
        <p className="mb-2 text-base text-muted">
          Bypass, reordenar y eliminar (estilo NLE).
        </p>
        {stack.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-3 py-2 text-base text-muted">
            Sin efectos en el clip. Añade uno desde el catálogo de abajo.
          </p>
        ) : (
          <ul className="space-y-1">
            {stack.map((fx, index) => (
              <li
                key={fx.stackId}
                className="flex items-center gap-1 rounded border border-border bg-panel-elevated px-2 py-1.5"
              >
                <button
                  type="button"
                  title={
                    fx.enabled !== false
                      ? "Desactivar (bypass)"
                      : "Activar efecto"
                  }
                  aria-label={
                    fx.enabled !== false
                      ? `Desactivar efecto ${fx.type}`
                      : `Activar efecto ${fx.type}`
                  }
                  aria-pressed={fx.enabled !== false}
                  onClick={() => toggleSelectedEffect(fx.stackId)}
                  className={`rounded px-1.5 font-mono text-base ${
                    fx.enabled !== false
                      ? "text-accent"
                      : "text-muted line-through"
                  }`}
                >
                  {fx.enabled !== false ? "●" : "○"}
                </button>
                <span className="min-w-0 flex-1 truncate text-xs">
                  {fx.type}
                  {fx.type === "filter" ? ` · ${fx.id}` : ""}
                  {fx.type === "speed" ? ` · ${fx.rate.toFixed(2)}×` : ""}
                  {fx.type === "gain" ? ` · ${fx.db.toFixed(1)} dB` : ""}
                  {fx.type === "opacity"
                    ? ` · ${Math.round(fx.value * 100)}%`
                    : ""}
                </span>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => reorderSelectedEffects(index, index - 1)}
                  className="px-1 text-base text-muted hover:text-foreground disabled:opacity-30"
                  title="Subir"
                  aria-label={`Subir efecto ${fx.type}`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={index === stack.length - 1}
                  onClick={() => reorderSelectedEffects(index, index + 1)}
                  className="px-1 text-base text-muted hover:text-foreground disabled:opacity-30"
                  title="Bajar"
                  aria-label={`Bajar efecto ${fx.type}`}
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => removeSelectedEffect(fx.stackId)}
                  className="px-1 text-base text-danger"
                  title="Eliminar"
                  aria-label={`Eliminar efecto ${fx.type}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-medium">Añadir del catálogo</p>
        {EFFECT_CATEGORIES.map((cat) => {
          const items = EFFECT_CATALOG.filter((e) => e.category === cat.id);
          if (!items.length) return null;
          return (
            <div key={cat.id} className="mb-2">
              <p className="mb-1 text-base uppercase tracking-wide text-muted">
                {cat.label}
              </p>
              <div className="flex flex-wrap gap-1">
                {items.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    title={entry.description}
                    onClick={() => addEffectFromCatalog(entry.id)}
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:border-accent hover:text-foreground"
                  >
                    + {entry.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
