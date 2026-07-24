"use client";

import { useEffect, useState } from "react";
import { EditorClient } from "@/components/EditorClient";
import { emptyEditorProject, useProjectStore } from "@/stores/project-store";

export function HomeStudioClient() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useProjectStore((s) => s.load);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Proyecto sin título" }),
        });
        if (!res.ok) {
          const body = await res.text();
          throw new Error(
            body.trim() ||
              `No se pudo crear el proyecto (HTTP ${res.status}). ¿Prisma / base de datos?`,
          );
        }
        const data = await res.json();
        if (!cancelled) setProjectId(data.project.id as string);
      } catch (err) {
        // Fallback: open editor locally so the CapCut shell still loads.
        const localId = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
        if (!cancelled) {
          load(emptyEditorProject(localId), []);
          setProjectId(localId);
          setError(
            err instanceof Error
              ? err.message
              : "Error al crear proyecto en el servidor",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  if (!projectId) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted">
        Abriendo Video Studio…
      </div>
    );
  }

  return (
    <>
      {error ? (
        <div className="fixed bottom-10 left-1/2 z-50 max-w-lg -translate-x-1/2 rounded-md border border-danger/40 bg-panel px-3 py-2 text-[11px] text-danger shadow-lg">
          Proyecto local (sin DB): {error}
        </div>
      ) : null}
      <EditorClient projectId={projectId} />
    </>
  );
}
