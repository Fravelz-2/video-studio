"use client";

import { AutomateHomeClient } from "@/components/AutomateHomeClient";

type Props = { projectId: string };

export function HomeStudioClient({ projectId }: Props) {
  return <AutomateHomeClient projectId={projectId} />;
}
