"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  className?: string;
  label?: string;
};

export function CreateProjectButton({
  className,
  label = "Nuevo proyecto",
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      className={className}
      onClick={() => {
        void (async () => {
          setBusy(true);
          try {
            const res = await fetch("/api/projects", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: "Proyecto sin título" }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = (await res.json()) as { project: { id: string } };
            router.push(`/edit/${data.project.id}`);
          } catch {
            setBusy(false);
          }
        })();
      }}
    >
      {busy ? "Creando…" : label}
    </button>
  );
}
