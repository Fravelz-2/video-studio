"use client";

import { useEffect, useRef, useState } from "react";

/** Format seconds as HH:MM:SS:FF at project fps. */
export function formatTimecode(seconds: number, fps: number): string {
  const f = Math.max(1, Math.round(fps) || 30);
  const totalFrames = Math.floor(Math.max(0, seconds) * f + 1e-9);
  const ff = totalFrames % f;
  const totalSec = Math.floor(totalFrames / f);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

/**
 * Parse flexible timecode into seconds.
 * Accepts HH:MM:SS:FF, MM:SS:FF, SS:FF, or a bare seconds number.
 * Separators: `:` `;` `,` `.` (last segment = frames when 2–4 parts).
 */
export function parseTimecode(input: string, fps: number): number | null {
  const f = Math.max(1, Math.round(fps) || 30);
  const cleaned = input.trim().replace(/[;,]/g, ":");
  if (!cleaned) return null;

  const parts = cleaned.split(":").map((p) => p.trim());
  if (parts.some((p) => p === "" || !/^\d+(\.\d+)?$/.test(p))) return null;

  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  let hh = 0;
  let mm = 0;
  let ss = 0;
  let ff = 0;

  if (nums.length === 1) {
    // Bare number → seconds (may include fraction).
    return Math.max(0, nums[0]!);
  }
  if (nums.length === 2) {
    ss = Math.floor(nums[0]!);
    ff = Math.floor(nums[1]!);
  } else if (nums.length === 3) {
    mm = Math.floor(nums[0]!);
    ss = Math.floor(nums[1]!);
    ff = Math.floor(nums[2]!);
  } else if (nums.length === 4) {
    hh = Math.floor(nums[0]!);
    mm = Math.floor(nums[1]!);
    ss = Math.floor(nums[2]!);
    ff = Math.floor(nums[3]!);
  } else {
    return null;
  }

  if (mm >= 60 || ss >= 60) return null;
  ff = Math.min(Math.max(0, ff), f - 1);
  return hh * 3600 + mm * 60 + ss + ff / f;
}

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
    if (!editing) setDraft(formatTimecode(seconds, fps));
  }, [seconds, fps, editing]);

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
