"use client";

import { useEffect, useEffectEvent, useId, useRef } from "react";
import type { ReactNode } from "react";

type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Extra-wide panel for media grids (e.g. projects with posters). */
  xl?: boolean;
  /** Optional id of descriptive text inside the dialog (aria-describedby). */
  descriptionId?: string;
};

const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function StudioDialog({
  open,
  title,
  onClose,
  children,
  wide,
  xl,
  descriptionId,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const onCloseEvent = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;
    lastFocusRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusables = () =>
      panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [];

    const id = requestAnimationFrame(() => {
      const bodyFirst =
        bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
      const list = focusables();
      (bodyFirst ?? list[0] ?? panel)?.focus();
    });

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseEvent();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const list = Array.from(focusables());
      if (list.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = list[0]!;
      const last = list[list.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("keydown", onKeyDown, true);
      lastFocusRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/60 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className={`max-h-[85vh] w-full cursor-default overflow-y-auto rounded-[var(--panel-radius)] border border-border bg-panel shadow-2xl outline-none ${
          xl ? "max-w-3xl" : wide ? "max-w-lg" : "max-w-md"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id={titleId} className="text-sm font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar diálogo"
            className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            Esc
          </button>
        </div>
        <div ref={bodyRef} className="p-4">
          {children}
        </div>
      </div>
    </div>
  );
}

export function MenuAction({
  label,
  hint,
  onClick,
  danger,
}: {
  label: string;
  hint?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full flex-col items-start rounded-lg border border-border px-3 py-2.5 text-left hover:border-accent hover:bg-panel-elevated ${
        danger ? "text-danger" : ""
      }`}
    >
      <span className="text-xs font-medium">{label}</span>
      {hint ? <span className="mt-0.5 text-base text-muted">{hint}</span> : null}
    </button>
  );
}
