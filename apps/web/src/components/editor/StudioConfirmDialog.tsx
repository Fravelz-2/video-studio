"use client";

import { useId } from "react";
import { StudioDialog } from "@/components/editor/StudioDialog";

type Props = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

/** Yes/no dialog replacing `window.confirm`. */
export function StudioConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  danger = false,
  onClose,
  onConfirm,
}: Props) {
  const descId = useId();

  return (
    <StudioDialog
      open={open}
      title={title}
      onClose={onClose}
      descriptionId={descId}
    >
      <div className="space-y-4">
        <p id={descId} className="text-sm text-muted">
          {message}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:text-foreground"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={
              danger
                ? "rounded-md bg-danger px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                : "rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </StudioDialog>
  );
}
