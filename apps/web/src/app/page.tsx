import { Suspense } from "react";
import { EditorClient } from "@/components/EditorClient";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-background text-muted">
          Cargando editor…
        </div>
      }
    >
      <EditorClient />
    </Suspense>
  );
}
