import { createId } from "./id";
import type { ClipFilterId, Effect } from "./types";
import { defaultFilterAmount, defaultFilterSoftness } from "./clip-fx-defaults";

export type EffectCategoryId =
  | "transform"
  | "color"
  | "stylize"
  | "audio"
  | "time";

export type EffectParamDef = {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
};

export type EffectCatalogEntry = {
  id: string;
  category: EffectCategoryId;
  label: string;
  description: string;
  /** Factory for a default effect instance. */
  create: () => Effect;
  params?: EffectParamDef[];
};

const AMOUNT = (
  label: string,
  min: number,
  max: number,
  step: number,
  fallback: number,
): EffectParamDef => ({
  key: "amount",
  label,
  min,
  max,
  step,
  default: fallback,
});

/** Declarative effect catalog (Kdenlive-style metadata → UI). */
export const EFFECT_CATALOG: EffectCatalogEntry[] = [
  {
    id: "speed",
    category: "time",
    label: "Velocidad",
    description: "Cambia la velocidad de reproducción del clip",
    create: () => ({ type: "speed", rate: 1, enabled: true }),
    params: [
      { key: "rate", label: "Velocidad", min: 0.25, max: 4, step: 0.05, default: 1 },
    ],
  },
  {
    id: "opacity",
    category: "transform",
    label: "Opacidad",
    description: "Transparencia del clip",
    create: () => ({ type: "opacity", value: 1, enabled: true }),
    params: [
      { key: "value", label: "Opacidad", min: 0, max: 1, step: 0.01, default: 1 },
    ],
  },
  {
    id: "gain",
    category: "audio",
    label: "Ganancia",
    description: "Volumen del clip en dB",
    create: () => ({ type: "gain", db: 0, enabled: true }),
    params: [
      { key: "db", label: "dB", min: -24, max: 12, step: 0.5, default: 0 },
    ],
  },
  {
    id: "filter-grayscale",
    category: "stylize",
    label: "B/N",
    description: "Filtro escala de grises",
    create: () => ({
      type: "filter",
      id: "grayscale",
      amount: defaultFilterAmount("grayscale"),
      enabled: true,
    }),
    params: [AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("grayscale"))],
  },
  {
    id: "filter-sepia",
    category: "stylize",
    label: "Sepia",
    description: "Filtro sepia",
    create: () => ({
      type: "filter",
      id: "sepia",
      amount: defaultFilterAmount("sepia"),
      enabled: true,
    }),
    params: [AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("sepia"))],
  },
  {
    id: "filter-blur",
    category: "stylize",
    label: "Blur",
    description: "Desenfoque suave",
    create: () => ({
      type: "filter",
      id: "blur",
      amount: defaultFilterAmount("blur"),
      enabled: true,
    }),
    params: [AMOUNT("Radio", 0, 20, 0.5, defaultFilterAmount("blur"))],
  },
  {
    id: "filter-contrast",
    category: "color",
    label: "Contraste",
    description: "Boost de contraste",
    create: () => ({
      type: "filter",
      id: "contrastBoost",
      amount: defaultFilterAmount("contrastBoost"),
      enabled: true,
    }),
    params: [AMOUNT("Contraste", 0.5, 2.5, 0.05, defaultFilterAmount("contrastBoost"))],
  },
  {
    id: "filter-brightness",
    category: "color",
    label: "Brillo",
    description: "Ajuste de brillo del clip",
    create: () => ({
      type: "filter",
      id: "brightness",
      amount: defaultFilterAmount("brightness"),
      enabled: true,
    }),
    params: [AMOUNT("Brillo", 0.25, 2, 0.05, defaultFilterAmount("brightness"))],
  },
  {
    id: "filter-saturate",
    category: "color",
    label: "Saturación",
    description: "Saturación de color",
    create: () => ({
      type: "filter",
      id: "saturate",
      amount: defaultFilterAmount("saturate"),
      enabled: true,
    }),
    params: [AMOUNT("Saturación", 0, 3, 0.05, defaultFilterAmount("saturate"))],
  },
  {
    id: "filter-hue",
    category: "color",
    label: "Tono",
    description: "Rotación de matiz",
    create: () => ({
      type: "filter",
      id: "hue",
      amount: defaultFilterAmount("hue"),
      enabled: true,
    }),
    params: [AMOUNT("Grados", -180, 180, 1, defaultFilterAmount("hue"))],
  },
  {
    id: "filter-invert",
    category: "stylize",
    label: "Invertir",
    description: "Invierte los colores",
    create: () => ({
      type: "filter",
      id: "invert",
      amount: defaultFilterAmount("invert"),
      enabled: true,
    }),
    params: [AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("invert"))],
  },
  {
    id: "filter-vignette",
    category: "color",
    label: "Vignette",
    description: "Oscurece los bordes",
    create: () => ({
      type: "filter",
      id: "vignette",
      amount: defaultFilterAmount("vignette"),
      softness: defaultFilterSoftness(),
      enabled: true,
    }),
    params: [
      AMOUNT("Intensidad", 0, 1, 0.01, defaultFilterAmount("vignette")),
      {
        key: "softness",
        label: "Suavizado",
        min: 0,
        max: 1,
        step: 0.01,
        default: defaultFilterSoftness(),
      },
    ],
  },
  {
    id: "filter-glow",
    category: "stylize",
    label: "Glow",
    description: "Resplandor suave",
    create: () => ({
      type: "filter",
      id: "glow",
      amount: defaultFilterAmount("glow"),
      enabled: true,
    }),
    params: [AMOUNT("Intensidad", 0, 1, 0.01, defaultFilterAmount("glow"))],
  },
  {
    id: "filter-grain",
    category: "stylize",
    label: "Grain",
    description: "Grano de película",
    create: () => ({
      type: "filter",
      id: "grain",
      amount: defaultFilterAmount("grain"),
      enabled: true,
    }),
    params: [AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("grain"))],
  },
  {
    id: "filter-sharpen",
    category: "stylize",
    label: "Sharpen",
    description: "Aumenta el detalle",
    create: () => ({
      type: "filter",
      id: "sharpen",
      amount: defaultFilterAmount("sharpen"),
      enabled: true,
    }),
    params: [AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("sharpen"))],
  },
  {
    id: "filter-duotone",
    category: "stylize",
    label: "Duotone",
    description: "Mapa luminancia a dos tonos (navy/crema)",
    create: () => ({
      type: "filter",
      id: "duotone",
      amount: defaultFilterAmount("duotone"),
      enabled: true,
    }),
    params: [AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("duotone"))],
  },
  {
    id: "filter-hatch",
    category: "stylize",
    label: "Hatch",
    description: "Líneas diagonales tipo grabado",
    create: () => ({
      type: "filter",
      id: "hatch",
      amount: defaultFilterAmount("hatch"),
      softness: 0.45,
      enabled: true,
    }),
    params: [
      AMOUNT("Cantidad", 0, 1, 0.01, defaultFilterAmount("hatch")),
      {
        key: "softness",
        label: "Densidad",
        min: 0,
        max: 1,
        step: 0.01,
        default: 0.45,
      },
    ],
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
  const stack = normalizeEffectStack(effects).filter((e) => {
    if (created.type === "filter" && e.type === "filter") {
      return e.id !== created.id;
    }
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

export function catalogEntryForEffect(effect: Effect): EffectCatalogEntry | undefined {
  if (effect.type === "filter") {
    const id = catalogIdForFilter(effect.id);
    return id ? EFFECT_CATALOG.find((e) => e.id === id) : undefined;
  }
  return EFFECT_CATALOG.find((e) => e.id === effect.type);
}

export function effectParamValue(effect: Effect, key: string): number | undefined {
  if (effect.type === "speed" && key === "rate") return effect.rate;
  if (effect.type === "opacity" && key === "value") return effect.value;
  if (effect.type === "gain" && key === "db") return effect.db;
  if (effect.type === "filter") {
    if (key === "amount") {
      return effect.amount ?? defaultFilterAmount(effect.id);
    }
    if (key === "softness") {
      return effect.softness ?? defaultFilterSoftness();
    }
  }
  return undefined;
}

export function updateEffectParams(
  effects: Effect[],
  stackId: string,
  params: Record<string, number>,
): Effect[] {
  return normalizeEffectStack(effects).map((e) => {
    if (e.stackId !== stackId) return e;
    if (e.type === "speed" && params.rate != null) {
      return {
        ...e,
        rate: Math.min(4, Math.max(0.25, params.rate)),
      };
    }
    if (e.type === "opacity" && params.value != null) {
      return {
        ...e,
        value: Math.min(1, Math.max(0, params.value)),
      };
    }
    if (e.type === "gain" && params.db != null) {
      return {
        ...e,
        db: Math.min(12, Math.max(-24, params.db)),
      };
    }
    if (e.type === "filter") {
      const next = { ...e };
      if (params.amount != null) next.amount = params.amount;
      if (params.softness != null) next.softness = params.softness;
      return next;
    }
    return e;
  });
}
