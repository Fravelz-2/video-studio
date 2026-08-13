"use client";

import { useState } from "react";
import {
  EFFECT_CATALOG,
  EFFECT_CATEGORIES,
  catalogEntryForEffect,
  effectParamValue,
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
  const updateSelectedEffectParams = useProjectStore(
    (s) => s.updateSelectedEffectParams,
  );
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const stack = normalizeEffectStack(clip.effects);
  const [selectedStackId, setSelectedStackId] = useState<string | null>(null);
  const selected =
    stack.find((e) => e.stackId === selectedStackId) ?? stack[0] ?? null;
  const selectedEntry = selected ? catalogEntryForEffect(selected) : undefined;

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
            {stack.map((fx, index) => {
              const entry = catalogEntryForEffect(fx);
              const label = entry?.label ?? fx.type;
              const active = selected?.stackId === fx.stackId;
              return (
                <li
                  key={fx.stackId}
                  className={`flex items-center gap-1 rounded border px-2 py-1.5 ${
                    active
                      ? "border-accent bg-accent-soft"
                      : "border-border bg-panel-elevated"
                  }`}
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
                        ? `Desactivar efecto ${label}`
                        : `Activar efecto ${label}`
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
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left text-xs"
                    onClick={() => setSelectedStackId(fx.stackId)}
                  >
                    {label}
                    {fx.type === "filter" ? ` · ${fx.id}` : ""}
                    {fx.type === "speed" ? ` · ${fx.rate.toFixed(2)}×` : ""}
                    {fx.type === "gain" ? ` · ${fx.db.toFixed(1)} dB` : ""}
                    {fx.type === "opacity"
                      ? ` · ${Math.round(fx.value * 100)}%`
                      : ""}
                  </button>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => reorderSelectedEffects(index, index - 1)}
                    className="px-1 text-base text-muted hover:text-foreground disabled:opacity-30"
                    title="Subir"
                    aria-label={`Subir efecto ${label}`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={index === stack.length - 1}
                    onClick={() => reorderSelectedEffects(index, index + 1)}
                    className="px-1 text-base text-muted hover:text-foreground disabled:opacity-30"
                    title="Bajar"
                    aria-label={`Bajar efecto ${label}`}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSelectedEffect(fx.stackId)}
                    className="px-1 text-base text-danger"
                    title="Eliminar"
                    aria-label={`Eliminar efecto ${label}`}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected && selectedEntry?.params?.length ? (
        <div className="space-y-2 rounded-md border border-border p-2">
          <p className="text-xs font-medium">
            {selectedEntry.label}
          </p>
          {selectedEntry.params.map((param) => {
            const value = effectParamValue(selected, param.key) ?? param.default;
            return (
              <label key={param.key} className="block text-base text-muted">
                <span className="mb-1 flex items-center justify-between">
                  <span>{param.label}</span>
                  <span className="font-mono text-xs text-foreground">
                    {Number.isInteger(param.step)
                      ? value.toFixed(0)
                      : value.toFixed(param.step < 0.1 ? 2 : 1)}
                  </span>
                </span>
                <input
                  type="range"
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  value={value}
                  aria-label={param.label}
                  onPointerDown={() => beginGesture()}
                  onPointerUp={() => endGesture()}
                  onPointerCancel={() => endGesture()}
                  onChange={(e) =>
                    updateSelectedEffectParams(selected.stackId, {
                      [param.key]: Number(e.target.value),
                    })
                  }
                  className="studio-slider w-full"
                />
              </label>
            );
          })}
        </div>
      ) : null}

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
                    onClick={() => {
                      addEffectFromCatalog(entry.id);
                      setSelectedStackId(null);
                    }}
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
