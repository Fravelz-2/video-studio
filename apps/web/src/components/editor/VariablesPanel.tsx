"use client";

import { useState } from "react";
import { useProjectStore } from "@/stores/project-store";

export function VariablesPanel() {
  const sourceTemplateId = useProjectStore((s) => s.sourceTemplateId);
  const values = useProjectStore((s) => s.variableValues);
  const setVariableValues = useProjectStore((s) => s.setVariableValues);
  const applyVariablesRemote = useProjectStore((s) => s.applyVariablesRemote);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!sourceTemplateId) return null;

  async function apply() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await applyVariablesRemote();
      setMessage(result.ok ? "Variables aplicadas" : (result.error ?? "Error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
        Variables de plantilla
      </p>
      <label className="block text-base text-muted">
        URL
        <input
          value={values.url ?? ""}
          onChange={(e) =>
            setVariableValues({ ...values, url: e.target.value })
          }
          className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
        />
      </label>
      <label className="block text-base text-muted">
        Texto
        <input
          value={values.texto ?? ""}
          onChange={(e) =>
            setVariableValues({ ...values, texto: e.target.value })
          }
          className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
        />
      </label>
      <label className="block text-base text-muted">
        Logo (asset id)
        <input
          value={values.logo ?? ""}
          onChange={(e) =>
            setVariableValues({ ...values, logo: e.target.value })
          }
          className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 font-mono text-xs outline-none focus:border-accent"
        />
      </label>
      <label className="block text-base text-muted">
        Color
        <input
          value={values.color ?? ""}
          onChange={(e) =>
            setVariableValues({ ...values, color: e.target.value })
          }
          placeholder="#RRGGBB"
          className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 font-mono text-xs outline-none focus:border-accent"
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => void apply()}
        className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
      >
        {busy ? "Aplicando…" : "Aplicar"}
      </button>
      {message ? (
        <p className="text-base text-muted">{message}</p>
      ) : null}
    </section>
  );
}
