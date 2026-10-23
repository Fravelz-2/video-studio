"use client";

import { useEffect, useState } from "react";
import type { TemplateVariable, TemplateVariableValues } from "@video-studio/core";
import { apiFetch } from "@/lib/api-fetch";
import { useProjectStore } from "@/stores/project-store";

export function VariablesPanel() {
  const sourceTemplateId = useProjectStore((s) => s.sourceTemplateId);
  const values = useProjectStore((s) => s.variableValues);
  const setVariableValues = useProjectStore((s) => s.setVariableValues);
  const applyVariablesRemote = useProjectStore((s) => s.applyVariablesRemote);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fetched, setFetched] = useState<{
    id: string;
    variables: TemplateVariable[];
  } | null>(null);

  useEffect(() => {
    if (!sourceTemplateId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch(`/api/templates/${sourceTemplateId}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          template: { variables: TemplateVariable[] };
        };
        if (!cancelled) {
          setFetched({
            id: sourceTemplateId,
            variables: data.template.variables,
          });
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceTemplateId]);

  if (!sourceTemplateId) return null;

  const variables =
    fetched?.id === sourceTemplateId ? fetched.variables : [];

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

  function setKey(key: keyof TemplateVariableValues, raw: string) {
    setVariableValues({ ...values, [key]: raw });
  }

  return (
    <section className="space-y-3">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
        Variables de plantilla
      </p>
      {variables.map((v) => {
        const mono = v.key === "logo" || v.key === "video" || v.key === "color";
        return (
          <label key={v.key} className="block text-base text-muted">
            {v.label}
            {v.key === "logo" || v.key === "video" ? " (asset id)" : ""}
            <input
              value={values[v.key] ?? ""}
              onChange={(e) => setKey(v.key, e.target.value)}
              placeholder={
                v.key === "url"
                  ? "https://…"
                  : v.key === "color"
                    ? "#RRGGBB"
                    : undefined
              }
              className={`mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent${mono ? " font-mono" : ""}`}
            />
          </label>
        );
      })}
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
