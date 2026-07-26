import type { Clip, ClipFilterId, Effect } from "./types";
import { effectIsEnabled } from "./effect-catalog";

export const CLIP_FILTER_PRESETS: Array<{
  id: ClipFilterId;
  label: string;
  css: string;
}> = [
  { id: "none", label: "Ninguno", css: "none" },
  { id: "grayscale", label: "B/N", css: "grayscale(1)" },
  { id: "sepia", label: "Sepia", css: "sepia(0.85)" },
  { id: "blur", label: "Blur", css: "blur(4px)" },
  { id: "contrastBoost", label: "Contraste", css: "contrast(1.35) saturate(1.1)" },
];

export function clipSpeedRate(clip: Clip): number {
  const fx = clip.effects.find(
    (e): e is Extract<Effect, { type: "speed" }> =>
      e.type === "speed" && effectIsEnabled(e),
  );
  if (!fx) return 1;
  return Math.min(4, Math.max(0.25, fx.rate));
}

export function clipFilterId(clip: Clip): ClipFilterId {
  const fx = clip.effects.find(
    (e): e is Extract<Effect, { type: "filter" }> =>
      e.type === "filter" && effectIsEnabled(e),
  );
  return fx?.id ?? "none";
}

export function clipFilterCss(clip: Clip): string {
  const id = clipFilterId(clip);
  return CLIP_FILTER_PRESETS.find((p) => p.id === id)?.css ?? "none";
}

/** Transition fade-out multiplier at the end of this clip (1 = full, 0 = gone). */
export function clipTransitionOutMul(clip: Clip, timelineT: number): number {
  const tr = clip.transitionOut;
  if (!tr || tr.durationSec <= 0) return 1;
  const end = clip.start + clip.duration;
  const startFade = end - tr.durationSec;
  if (timelineT < startFade) return 1;
  if (timelineT >= end) return 0;
  return Math.max(0, Math.min(1, (end - timelineT) / tr.durationSec));
}

/**
 * Fade-in multiplier when the previous abutting clip has crossfade.
 * Returns 1 when not in a crossfade-in window.
 */
export function clipTransitionInMul(
  clip: Clip,
  prev: Clip | null | undefined,
  timelineT: number,
): number {
  if (!prev?.transitionOut || prev.transitionOut.type !== "crossfade") return 1;
  const d = prev.transitionOut.durationSec;
  if (d <= 0) return 1;
  const endPrev = prev.start + prev.duration;
  if (Math.abs(clip.start - endPrev) > 0.08) return 1;
  const fadeStart = endPrev - d;
  if (timelineT < fadeStart || timelineT > endPrev + 1e-4) return 1;
  return Math.max(0, Math.min(1, (timelineT - fadeStart) / d));
}

export function setClipEffect<T extends Effect["type"]>(
  effects: Effect[],
  type: T,
  value: Extract<Effect, { type: T }> | null,
): Effect[] {
  const without = effects.filter((e) => e.type !== type);
  if (!value) return without;
  return [...without, value];
}
