import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorClient } from "@/components/EditorClient";

export const metadata: Metadata = {
  title: { absolute: "Video Studio" },
  description:
    "Editor de vídeo híbrido local — automatización, timeline y export.",
  alternates: { canonical: "/" },
  robots: { index: false, follow: false },
  openGraph: {
    title: "Video Studio",
    description:
      "Editor de vídeo híbrido local — automatización, timeline y export.",
    url: "/",
  },
};

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          className="flex h-dvh items-center justify-center bg-background text-muted"
        >
          Cargando Video Studio…
        </div>
      }
    >
      <EditorClient />
    </Suspense>
  );
}
