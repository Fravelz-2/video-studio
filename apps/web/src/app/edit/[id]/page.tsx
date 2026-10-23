import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorClient } from "@/components/EditorClient";
import { StudioShellSkeleton } from "@/components/loading";
import { prisma } from "@video-studio/db";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const project = await prisma.project.findUnique({
      where: { id },
      select: { name: true },
    });
    return {
      title: project?.name?.trim() || "Editor",
      robots: { index: false, follow: false },
    };
  } catch {
    return {
      title: "Editor",
      robots: { index: false, follow: false },
    };
  }
}

export default async function EditPage({ params }: Props) {
  const { id } = await params;
  return (
    <Suspense fallback={<StudioShellSkeleton label="Cargando editor…" />}>
      <EditorClient projectId={id} />
    </Suspense>
  );
}
