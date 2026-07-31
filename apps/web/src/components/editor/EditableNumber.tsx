"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  value: number;
  /** Full display string (e.g. `12%`). Falls back to formatted value + suffix. */
  display?: string;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  className?: string;
  title?: string;
  onChange: (v: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
};

function formatDefault(value: number, step: number, suffix: string): string {
  const decimals =
    step > 0 && step < 1 ? Math.min(4, Math.ceil(-Math.log10(step))) : 0;
  const n = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  return `${n}${suffix}`;
}

function clamp(n: number, min?: number, max?: number): number {
  let v = n;
  if (min != null) v = Math.max(min, v);
  if (max != null) v = Math.min(max, v);
  return v;
}

function snap(n: number, step?: number): number {
  if (step == null || step <= 0) return n;
  const rounded = Math.round(n / step) * step;
  const decimals =
    step < 1 ? Math.min(6, Math.ceil(-Math.log10(step)) + 1) : 0;
  return decimals > 0 ? Number(rounded.toFixed(decimals)) : rounded;
}

/**
 * Click-to-edit numeric readout used next to sliders (CapCut-style).
 */
export function EditableNumber({
  value,
  display,
  min,
  max,
  step = 1,
  suffix = "",
  disabled,
  className = "",
  title = "Clic para editar",
  onChange,
  onGestureStart,
  onGestureEnd,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const shown = display ?? formatDefault(value, step, suffix);

  useEffect(() => {
    if (editing) {
      inputRef.current?.select();
    }
  }, [editing]);

  function startEdit(e: React.MouseEvent | React.KeyboardEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setDraft(
      step < 1 && step > 0
        ? String(Number(value.toFixed(Math.ceil(-Math.log10(step)))))
        : String(Math.round(value)),
    );
    setEditing(true);
  }

  function commit() {
    const raw = draft.trim().replace(",", ".").replace(/%$/, "").replace(/°$/, "");
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setEditing(false);
      return;
    }
    onGestureStart?.();
    onChange(snap(clamp(n, min, max), step));
    onGestureEnd?.();
    setEditing(false);
  }

  function cancel() {
    setEditing(false);
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={draft}
        aria-label={title}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        className={`w-14 rounded border border-accent bg-panel-elevated px-1 py-0 text-right font-mono text-foreground outline-none ${className}`}
      />
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={`${title}: ${shown}`}
      onClick={startEdit}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") startEdit(e);
      }}
      className={`rounded px-0.5 font-mono text-foreground hover:bg-accent/20 disabled:opacity-50 ${className}`}
    >
      {shown}
    </button>
  );
}
