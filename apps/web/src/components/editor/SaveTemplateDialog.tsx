"use client";

import { useId, useState } from "react";
import type { TemplateBinding } from "@video-studio/core";
import { PosterFramePicker } from "@/components/editor/PosterFramePicker";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { apiFetch } from "@/lib/api-fetch";

type Props = {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectName?: string;
  bindings?: TemplateBinding[];
};

export function SaveTemplateDialog({
  open,
  onClose,
  projectId,
  projectName,
  bindings,
}: Props) {
  const nameId = useId();
  const errorId = useId();
  const [name, setName] = useState(
    projectName ? `${projectName} (plantilla)` : "Nueva plantilla",
  );
  const [posterAtSec, setPosterAtSec] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [session, setSession] = useState({ open, projectName });

  if (open !== session.open || (open && projectName !== session.projectName)) {
    setSession({ open, projectName });
    if (open) {
      setName(projectName ? `${projectName} (plantilla)` : "Nueva plantilla");
      setPosterAtSec(null);
      setBusy(false);
      setError(null);
      setDone(false);
    }
  }

  async function submit() {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          name: name.trim(),
          bindings: bindings?.length ? bindings : undefined,
          posterAtSec: posterAtSec ?? undefined,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
      setBusy(false);
    }
  }

  return (
    <StudioDialog open={open} title="Guardar como plantilla" onClose={onClose}>
      {done ? (
        <div className="space-y-3">
          <p className="text-xs text-foreground" role="status">
            Plantilla guardada. Aparecerá en Proyectos → Plantillas.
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
            <p id={errorId} className="text-base text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <label htmlFor={nameId} className="block text-base text-muted">
            Nombre
            <input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
            />
          </label>
          {open ? (
            <PosterFramePicker
              projectId={projectId}
              value={posterAtSec}
              onChange={setPosterAtSec}
            />
          ) : null}
          <p className="text-base text-muted">
            Se detectarán placeholders {"{{url}}"}, {"{{texto}}"}, etc. en textos
            del canvas.
          </p>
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
              disabled={busy || !name.trim()}
              aria-busy={busy}
              onClick={() => void submit()}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      )}
    </StudioDialog>
  );
}
