import { createId } from "./id";
import type { ClipFilterId, Effect } from "./types";

export type EffectCategoryId =
  | "transform"
  | "color"
  | "stylize"
  | "audio"
  | "time";

export type EffectCatalogEntry = {
  id: string;
  category: EffectCategoryId;
  label: string;
  description: string;
  /** Factory for a default effect instance. */
  create: () => Effect;
};

/** Declarative effect catalog (Kdenlive-style metadata → UI). */
export const EFFECT_CATALOG: EffectCatalogEntry[] = [
  {
    id: "speed",
    category: "time",
    label: "Velocidad",
    description: "Cambia la velocidad de reproducción del clip",
    create: () => ({ type: "speed", rate: 1, enabled: true }),
  },
  {
    id: "opacity",
    category: "transform",
    label: "Opacidad",
    description: "Transparencia del clip",
    create: () => ({ type: "opacity", value: 1, enabled: true }),
  },
  {
    id: "gain",
    category: "audio",
    label: "Ganancia",
    description: "Volumen del clip en dB",
    create: () => ({ type: "gain", db: 0, enabled: true }),
  },
  {
    id: "filter-grayscale",
    category: "stylize",
    label: "B/N",
    description: "Filtro escala de grises",
    create: () => ({ type: "filter", id: "grayscale", enabled: true }),
  },
  {
    id: "filter-sepia",
    category: "stylize",
    label: "Sepia",
    description: "Filtro sepia",
    create: () => ({ type: "filter", id: "sepia", enabled: true }),
  },
  {
    id: "filter-blur",
    category: "stylize",
    label: "Blur",
    description: "Desenfoque suave",
    create: () => ({ type: "filter", id: "blur", enabled: true }),
  },
  {
    id: "filter-contrast",
    category: "color",
    label: "Contraste",
    description: "Boost de contraste",
    create: () => ({ type: "filter", id: "contrastBoost", enabled: true }),
  },
];

export const EFFECT_CATEGORIES: Array<{
  id: EffectCategoryId;
  label: string;
}> = [
  { id: "time", label: "Tiempo" },
  { id: "transform", label: "Transform" },
  { id: "color", label: "Color" },
  { id: "stylize", label: "Estilo" },
  { id: "audio", label: "Audio" },
];

export type StackedEffect = Effect & { stackId: string };

/** Normalize legacy effects (no enabled/stackId) into stacked form. */
export function normalizeEffectStack(effects: Effect[]): StackedEffect[] {
  return effects.map((e, i) => ({
    ...e,
    enabled: e.enabled !== false,
    stackId: e.stackId ?? `fx-${e.type}-${i}-${createId().slice(0, 6)}`,
  }));
}

export function effectIsEnabled(e: Effect): boolean {
  return e.enabled !== false;
}

export function toggleEffectEnabled(
  effects: Effect[],
  stackId: string,
): Effect[] {
  return normalizeEffectStack(effects).map((e) =>
    e.stackId === stackId ? { ...e, enabled: !effectIsEnabled(e) } : e,
  );
}

export function removeEffectFromStack(
  effects: Effect[],
  stackId: string,
): Effect[] {
  return normalizeEffectStack(effects).filter((e) => e.stackId !== stackId);
}

export function reorderEffectStack(
  effects: Effect[],
  fromIndex: number,
  toIndex: number,
): Effect[] {
  const stack = normalizeEffectStack(effects);
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= stack.length ||
    toIndex >= stack.length ||
    fromIndex === toIndex
  ) {
    return stack;
  }
  const next = [...stack];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function addCatalogEffect(
  effects: Effect[],
  catalogId: string,
): Effect[] {
  const entry = EFFECT_CATALOG.find((e) => e.id === catalogId);
  if (!entry) return effects;
  const created = entry.create();
  const stacked: StackedEffect = {
    ...created,
    enabled: true,
    stackId: createId(),
  };
  // Replace same type for singleton-ish effects (speed/opacity/gain/filter)
  const stack = normalizeEffectStack(effects).filter((e) => {
    if (created.type === "filter" && e.type === "filter") return false;
    if (created.type !== "filter" && e.type === created.type) return false;
    return true;
  });
  return [...stack, stacked];
}

export function catalogIdForFilter(id: ClipFilterId): string | null {
  if (id === "none") return null;
  if (id === "contrastBoost") return "filter-contrast";
  return `filter-${id}`;
}
