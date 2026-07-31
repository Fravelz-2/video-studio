"use client";

import { useEffect, useId, useRef, useState } from "react";
import { StudioDialog } from "@/components/editor/StudioDialog";

type Props = {
  open: boolean;
  title: string;
  label: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  placeholder?: string;
  onClose: () => void;
  onConfirm: (value: string) => void;
};

/** Text-input dialog replacing `window.prompt`. */
export function StudioPromptDialog({
  open,
  title,
  label,
  defaultValue = "",
  confirmLabel = "Crear",
  cancelLabel = "Cancelar",
  placeholder,
  onClose,
  onConfirm,
}: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [syncedOpen, setSyncedOpen] = useState(open);

  if (open !== syncedOpen) {
    setSyncedOpen(open);
    if (open) setValue(defaultValue);
  }

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  function submit() {
    onConfirm(value);
    onClose();
  }

  return (
    <StudioDialog open={open} title={title} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor={inputId} className="block text-base text-muted">
          {label}
          <input
            ref={inputRef}
            id={inputId}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            aria-required="true"
            className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs text-foreground outline-none focus:border-accent"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:text-foreground"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </StudioDialog>
  );
}
