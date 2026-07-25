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
    let t = parsed;
    if (maxSeconds != null && Number.isFinite(maxSeconds)) {
      t = Math.min(t, Math.max(0, maxSeconds));
    }
    const f = Math.max(1, Math.round(fps) || 30);
    t = Math.round(t * f) / f;
    onSeek(Math.max(0, t));
    setInvalid(false);
    setEditing(false);
  }

  function cancel() {
    setDraft(display);
    setInvalid(false);
    setEditing(false);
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
      title="HH:MM:SS:FF — Enter confirma, Esc cancela"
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
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancel();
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
