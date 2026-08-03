"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  DropdownItem,
  DropdownSeparator,
  StudioDropdown,
} from "@/components/editor/StudioDropdown";
import { useProjectStore } from "@/stores/project-store";

const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;
const RATE_MIN = 0.25;
const RATE_MAX = 2;

export function formatPlaybackRateLabel(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  const text =
    Number.isInteger(rounded) || Math.abs(rounded - Math.round(rounded)) < 0.001
      ? String(Math.round(rounded))
      : String(rounded);
  return `${text}x`;
}

function ratesMatch(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.01;
}

function parseCustomRate(raw: string): number | null {
  const n = Number(raw.replace(",", ".").trim());
  if (!Number.isFinite(n)) return null;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, n));
}

export function PlaybackSpeedControl() {
  const playbackRate = useProjectStore((s) => s.playbackRate);
  const setPlaybackRate = useProjectStore((s) => s.setPlaybackRate);
  const [open, setOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const triggerId = useId();
  const menuId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  function setMenuOpen(next: boolean) {
    setOpen(next);
    if (!next) setCustomMode(false);
  }

  useEffect(() => {
    if (!open || !customMode) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [open, customMode]);

  function close() {
    setMenuOpen(false);
  }

  function applyPreset(rate: number) {
    setPlaybackRate(rate);
    close();
  }

  function applyCustom() {
    const next = parseCustomRate(customDraft);
    if (next == null) return;
    setPlaybackRate(next);
    close();
  }

  const label = formatPlaybackRateLabel(playbackRate);
  const isCustomActive = !SPEED_PRESETS.some((p) => ratesMatch(playbackRate, p));

  return (
    <div className="relative">
      <button
        id={triggerId}
        type="button"
        title="Velocidad de reproducción"
        aria-label={`Velocidad de reproducción ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setMenuOpen(!open)}
        className={`rounded border border-transparent px-1.5 py-0.5 font-mono text-base hover:border-border ${
          playbackRate !== 1
            ? "text-accent hover:text-accent"
            : "text-muted hover:text-foreground"
        }`}
      >
        {label}
      </button>
      <StudioDropdown
        id={menuId}
        open={open}
        onClose={close}
        align="right"
        side="top"
        triggerId={triggerId}
        className="min-w-[160px]"
      >
        {SPEED_PRESETS.map((rate) => (
          <DropdownItem
            key={rate}
            label={formatPlaybackRateLabel(rate)}
            active={ratesMatch(playbackRate, rate)}
            onClick={() => applyPreset(rate)}
          />
        ))}
        <DropdownSeparator />
        {customMode ? (
          <div className="px-3 py-2" role="none">
            <label
              className="mb-1 block text-base text-muted"
              htmlFor={`${menuId}-custom`}
            >
              Personalizado (0.25–2)
            </label>
            <input
              ref={inputRef}
              id={`${menuId}-custom`}
              type="number"
              inputMode="decimal"
              min={RATE_MIN}
              max={RATE_MAX}
              step={0.05}
              value={customDraft}
              aria-label="Velocidad personalizada"
              onChange={(e) => setCustomDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyCustom();
                }
              }}
              className="w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 font-mono text-xs text-foreground outline-none focus-visible:border-accent"
            />
            <p className="mt-1 text-base text-muted">Enter para aplicar</p>
          </div>
        ) : (
          <DropdownItem
            label="Personalizado…"
            active={isCustomActive}
            hint={isCustomActive ? label : undefined}
            onClick={() => {
              setCustomDraft(String(Math.round(playbackRate * 100) / 100));
              setCustomMode(true);
            }}
          />
        )}
      </StudioDropdown>
    </div>
  );
}
