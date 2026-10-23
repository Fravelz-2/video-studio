"use client";

import { useEffect, useRef, useState } from "react";
import {
  clamp,
  formatNudgeDraft,
  handleNumberArrowKey,
  parseNumericDraft,
  snap,
} from "@/components/editor/nudgeNumber";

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
  const nudgingRef = useRef(false);

  const shown = display ?? formatDefault(value, step, suffix);

  useEffect(() => {
    if (editing) {
      inputRef.current?.select();
    }
  }, [editing]);

  function endNudgeGesture() {
    if (!nudgingRef.current) return;
    nudgingRef.current = false;
    onGestureEnd?.();
  }

  function applyNudge(next: number) {
    if (!nudgingRef.current) {
      nudgingRef.current = true;
      onGestureStart?.();
    }
    onChange(next);
  }

  function startEdit(e: React.MouseEvent | React.KeyboardEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    endNudgeGesture();
    setDraft(formatNudgeDraft(value, step));
    setEditing(true);
  }

  function commit() {
    endNudgeGesture();
    const n = parseNumericDraft(draft);
    if (n == null) {
      setEditing(false);
      return;
    }
    onGestureStart?.();
    onChange(snap(clamp(n, min, max), step));
    onGestureEnd?.();
    setEditing(false);
  }

  function cancel() {
    endNudgeGesture();
    setEditing(false);
  }

  function onArrowKeyUp(e: React.KeyboardEvent) {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      endNudgeGesture();
    }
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
        onBlur={() => {
          if (nudgingRef.current) {
            endNudgeGesture();
            setEditing(false);
            return;
          }
          commit();
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
            return;
          }
          const parsed = parseNumericDraft(draft);
          const base = parsed ?? value;
          const next = handleNumberArrowKey(e, {
            value: base,
            step,
            min,
            max,
          });
          if (next == null) return;
          applyNudge(next);
          setDraft(formatNudgeDraft(next, step));
        }}
        onKeyUp={onArrowKeyUp}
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
      onBlur={endNudgeGesture}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          startEdit(e);
          return;
        }
        const next = handleNumberArrowKey(e, { value, step, min, max });
        if (next == null) return;
        applyNudge(next);
      }}
      onKeyUp={onArrowKeyUp}
      className={`rounded px-0.5 font-mono text-foreground hover:bg-accent/20 disabled:opacity-50 ${className}`}
    >
      {shown}
    </button>
  );
}
