"use client";

import { EditorClient } from "@/components/EditorClient";

type Props = { projectId: string };

export function HomeStudioClient({ projectId }: Props) {
  return <EditorClient projectId={projectId} />;
}
