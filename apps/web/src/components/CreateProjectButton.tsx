"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Spinner } from "@/components/loading";
import { apiFetch } from "@/lib/api-fetch";

type Props = {
  className?: string;
  label?: string;
  /** Called before the create request (e.g. close menus). */
  onBeforeCreate?: () => void;
};

export function CreateProjectButton({
  className,
  label = "Nuevo proyecto",
  onBeforeCreate,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="relative inline-flex flex-col">
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        aria-label={busy ? "Creando proyecto" : label}
        className={className}
        onClick={() => {
          onBeforeCreate?.();
          void (async () => {
            setBusy(true);
            setError(null);
            try {
              const res = await apiFetch("/api/projects", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: "Proyecto sin título" }),
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const data = (await res.json()) as { project: { id: string } };
              router.push(`/edit/${data.project.id}`);
            } catch {
              setError("No se pudo crear el proyecto");
              setBusy(false);
            }
          })();
        }}
      >
        {busy ? (
          <span className="inline-flex items-center gap-1.5">
            <Spinner size="sm" />
            Creando…
          </span>
        ) : (
          label
        )}
      </button>
      {error ? (
        <span role="alert" aria-live="assertive" className="mt-0.5 px-2 text-base text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}
