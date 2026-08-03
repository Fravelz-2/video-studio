"use client";

import { useEffect, useRef, useState } from "react";
import { formatTimecode, parseTimecode } from "@/lib/timecode";

type Props = {
  seconds: number;
  fps: number;
  maxSeconds?: number;
  onSeek: (seconds: number) => void;
  className?: string;
};

function clampTimecode(t: number, maxSeconds?: number): number {
  let next = Math.max(0, t);
  if (maxSeconds != null && Number.isFinite(maxSeconds)) {
    next = Math.min(next, Math.max(0, maxSeconds));
  }
  return next;
}

function snapToFrame(t: number, fps: number): number {
  const f = Math.max(1, Math.round(fps) || 30);
  return Math.round(t * f) / f;
}

function nudgeTimecode(
  current: number,
  key: "ArrowUp" | "ArrowDown",
  fps: number,
  shift: boolean,
  maxSeconds?: number,
): number {
  const f = Math.max(1, Math.round(fps) || 30);
  const frames = (shift ? 10 : 1) * (key === "ArrowUp" ? 1 : -1);
  return snapToFrame(clampTimecode(current + frames / f, maxSeconds), f);
}

export function TimecodeInput({
  seconds,
  fps,
  maxSeconds,
  onSeek,
  className = "",
}: Props) {
  const display = formatTimecode(seconds, fps);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(display);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.select();
    }
  }, [editing]);

  function commit(raw: string) {
    const parsed = parseTimecode(raw, fps);
    if (parsed == null) {
      setInvalid(true);
      setDraft(display);
      setEditing(false);
      return;
    }
    const t = snapToFrame(clampTimecode(parsed, maxSeconds), fps);
    onSeek(t);
    setInvalid(false);
    setEditing(false);
  }

  function cancel() {
    setDraft(display);
    setInvalid(false);
    setEditing(false);
  }

  function applyArrowNudge(
    e: React.KeyboardEvent,
    currentSeconds: number,
  ): number | null {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return null;
    e.preventDefault();
    e.stopPropagation();
    const next = nudgeTimecode(
      currentSeconds,
      e.key,
      fps,
      e.shiftKey,
      maxSeconds,
    );
    onSeek(next);
    setInvalid(false);
    return next;
  }

  if (!editing) {
    return (
      <button
        type="button"
        title="Ir a timecode (clic para editar)"
        aria-label={`Timecode ${display}. Clic para editar y saltar a un fotograma`}
        onClick={() => {
          setDraft(display);
          setInvalid(false);
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setDraft(display);
            setInvalid(false);
            setEditing(true);
            return;
          }
          applyArrowNudge(e, seconds);
        }}
        className={`rounded px-1 py-0.5 font-mono text-base text-muted hover:bg-panel hover:text-foreground ${className}`}
      >
        {display}
      </button>
    );
  }

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      spellCheck={false}
      autoComplete="off"
      aria-label="Editar timecode HH:MM:SS:FF"
      aria-invalid={invalid}
      title="HH:MM:SS:FF — Enter confirma, Esc cancela, ↑/↓ ±1 frame"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        setInvalid(false);
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          commit(draft);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
          return;
        }
        const parsed = parseTimecode(draft, fps);
        const base = parsed ?? seconds;
        const next = applyArrowNudge(e, base);
        if (next != null) {
          setDraft(formatTimecode(next, fps));
        }
      }}
      className={`w-[8.5rem] rounded border px-1 py-0.5 font-mono text-base outline-none ${
        invalid
          ? "border-danger bg-danger/10 text-danger"
          : "border-accent bg-panel text-foreground"
      } ${className}`}
    />
  );
}
