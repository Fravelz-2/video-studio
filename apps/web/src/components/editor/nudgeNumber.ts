export function clamp(n: number, min?: number, max?: number): number {
  let v = n;
  if (min != null) v = Math.max(min, v);
  if (max != null) v = Math.min(max, v);
  return v;
}

export function snap(n: number, step?: number): number {
  if (step == null || step <= 0) return n;
  const rounded = Math.round(n / step) * step;
  const decimals =
    step < 1 ? Math.min(6, Math.ceil(-Math.log10(step)) + 1) : 0;
  return decimals > 0 ? Number(rounded.toFixed(decimals)) : rounded;
}

/** Strip common suffixes and normalize decimal separator. */
export function parseNumericDraft(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".").replace(/%$/, "").replace(/°$/, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function formatNudgeDraft(value: number, step: number): string {
  if (step > 0 && step < 1) {
    return String(Number(value.toFixed(Math.ceil(-Math.log10(step)))));
  }
  return String(Math.round(value));
}

export function nudgeNumber(
  current: number,
  key: "ArrowUp" | "ArrowDown",
  opts: { step: number; min?: number; max?: number; shift: boolean },
): number {
  const mult = opts.shift ? 10 : 1;
  const delta = opts.step * mult * (key === "ArrowUp" ? 1 : -1);
  return snap(clamp(current + delta, opts.min, opts.max), opts.step);
}

type ArrowKeyEvent = {
  key: string;
  shiftKey: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
};

/**
 * Handle ArrowUp/Down on a native or text numeric field.
 * Returns the new value if handled, otherwise null.
 */
export function handleNumberArrowKey(
  e: ArrowKeyEvent,
  opts: {
    value: number;
    step?: number;
    min?: number;
    max?: number;
  },
): number | null {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return null;
  e.preventDefault();
  e.stopPropagation();
  return nudgeNumber(opts.value, e.key, {
    step: opts.step ?? 1,
    min: opts.min,
    max: opts.max,
    shift: e.shiftKey,
  });
}
