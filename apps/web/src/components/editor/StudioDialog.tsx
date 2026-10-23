"use client";

import { useEffect, useId, useRef } from "react";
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!open) {
      if (dialog.open) dialog.close();
      return;
    }

    lastFocusRef.current = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();

    const id = requestAnimationFrame(() => {
      const bodyFirst =
        bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
      (bodyFirst ?? dialog)?.focus();
    });

    return () => {
      cancelAnimationFrame(id);
      lastFocusRef.current?.focus?.();
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={`fixed inset-0 z-50 m-auto max-h-[85vh] w-[calc(100%-2rem)] cursor-default overflow-y-auto rounded-[var(--panel-radius)] border border-border bg-panel p-0 text-foreground shadow-2xl outline-none open:flex open:flex-col [&::backdrop]:bg-black/60 ${
        xl ? "max-w-3xl" : wide ? "max-w-lg" : "max-w-md"
      }`}
      onClose={onClose}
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
    </dialog>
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
