"use client";

import { useState } from "react";
import { PosterFramePicker } from "@/components/editor/PosterFramePicker";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { apiFetch } from "@/lib/api-fetch";

type Props = {
  open: boolean;
  onClose: () => void;
  projectId: string;
};

export function PosterPickerDialog({ open, onClose, projectId }: Props) {
  const [atSec, setAtSec] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [session, setSession] = useState({ open, projectId });

  if (open !== session.open || (open && projectId !== session.projectId)) {
    setSession({ open, projectId });
    if (open) {
      setAtSec(null);
      setBusy(false);
      setError(null);
      setDone(false);
    }
  }

  async function save() {
    if (atSec == null) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/poster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ atSec }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la portada");
    } finally {
      setBusy(false);
    }
  }

  return (
    <StudioDialog open={open} title="Elegir portada" onClose={onClose}>
      {done ? (
        <div className="space-y-3">
          <p className="text-xs text-foreground" role="status">
            Portada actualizada. Se verá en Proyectos.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            >
              Listo
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {error ? (
            <p className="text-base text-danger" role="alert">
              {error}
            </p>
          ) : null}
          {open ? (
            <PosterFramePicker
              projectId={projectId}
              value={atSec}
              onChange={setAtSec}
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border px-3 py-1.5 text-xs text-muted"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy || atSec == null}
              aria-busy={busy}
              onClick={() => void save()}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? "Guardando…" : "Usar este frame"}
            </button>
          </div>
        </div>
      )}
    </StudioDialog>
  );
}
