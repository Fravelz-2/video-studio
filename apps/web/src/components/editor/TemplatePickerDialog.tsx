"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { TemplateVariable, TemplateVariableValues } from "@video-studio/core";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { apiFetch } from "@/lib/api-fetch";

type TemplateListItem = {
  id: string;
  name: string;
  origin: string;
  variables: TemplateVariable[];
};

type Props = {
  open: boolean;
  onClose: () => void;
  initialTemplateId?: string | null;
};

export function TemplatePickerDialog({
  open,
  onClose,
  initialTemplateId = null,
}: Props) {
  return (
    <StudioDialog open={open} title="Desde plantilla" onClose={onClose} wide>
      {open ? (
        <TemplatePickerBody
          key={initialTemplateId ?? "none"}
          onClose={onClose}
          initialTemplateId={initialTemplateId}
        />
      ) : null}
    </StudioDialog>
  );
}

function TemplatePickerBody({
  onClose,
  initialTemplateId,
}: {
  onClose: () => void;
  initialTemplateId: string | null;
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [values, setValues] = useState<TemplateVariableValues>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch("/api/templates");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { templates: TemplateListItem[] };
        if (cancelled) return;
        setTemplates(data.templates);
        const pick =
          initialTemplateId &&
          data.templates.some((t) => t.id === initialTemplateId)
            ? initialTemplateId
            : (data.templates[0]?.id ?? null);
        setSelectedId(pick);
        setValues({});
        setReady(true);
      } catch {
        if (cancelled) return;
        setError("No se pudieron cargar las plantillas.");
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialTemplateId]);

  const selected = templates.find((t) => t.id === selectedId) ?? null;

  async function submit() {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      const cleaned: TemplateVariableValues = {};
      if (values.url?.trim()) cleaned.url = values.url.trim();
      if (values.texto?.trim()) cleaned.texto = values.texto.trim();
      if (values.logo?.trim()) cleaned.logo = values.logo.trim();
      if (values.color?.trim()) cleaned.color = values.color.trim();

      const res = await apiFetch("/api/projects/from-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: selectedId,
          values: cleaned,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { project: { id: string } };
      onClose();
      router.push(`/edit/${data.project.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el proyecto");
      setBusy(false);
    }
  }

  return (
    <>
      {error ? (
        <p className="mb-3 text-base text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {!ready ? (
        <p className="text-base text-muted" role="status" aria-live="polite">
          Cargando…
        </p>
      ) : templates.length === 0 ? (
        <p className="text-base text-muted">No hay plantillas disponibles.</p>
      ) : (
        <div className="space-y-4">
          <label className="block text-base text-muted">
            Plantilla
            <select
              value={selectedId ?? ""}
              onChange={(e) => {
                setSelectedId(e.target.value || null);
                setValues({});
              }}
              className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.origin === "system" ? " (sistema)" : ""}
                </option>
              ))}
            </select>
          </label>

          {selected ? (
            <div className="space-y-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Variables
              </p>
              <label className="block text-base text-muted">
                URL
                <input
                  value={values.url ?? ""}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, url: e.target.value }))
                  }
                  placeholder="https://…"
                  className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
                />
              </label>
              <label className="block text-base text-muted">
                Texto
                <input
                  value={values.texto ?? ""}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, texto: e.target.value }))
                  }
                  className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
                />
              </label>
              <label className="block text-base text-muted">
                Logo (asset id)
                <input
                  value={values.logo ?? ""}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, logo: e.target.value }))
                  }
                  className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 font-mono text-xs outline-none focus:border-accent"
                />
              </label>
              <label className="block text-base text-muted">
                Color
                <input
                  value={values.color ?? ""}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, color: e.target.value }))
                  }
                  placeholder="#RRGGBB"
                  className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 font-mono text-xs outline-none focus:border-accent"
                />
              </label>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:text-foreground"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy || !selectedId}
              onClick={() => void submit()}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? "Creando…" : "Crear proyecto"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
