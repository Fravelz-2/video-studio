export type JobArtifact = {
  kind: "video" | "audio" | "srt" | "image" | "json";
  path: string;
  label: string;
};

const KINDS = new Set<JobArtifact["kind"]>([
  "video",
  "audio",
  "srt",
  "image",
  "json",
]);

function isArtifact(value: unknown): value is JobArtifact {
  if (!value || typeof value !== "object") return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a.kind === "string" &&
    KINDS.has(a.kind as JobArtifact["kind"]) &&
    typeof a.path === "string" &&
    a.path.length > 0 &&
    typeof a.label === "string"
  );
}

/** Rebuild job artifacts from completed steps only (retry-safe). */
export function artifactsFromCompletedSteps(
  steps: Array<{ status: string; resultJson?: string | null }>,
): JobArtifact[] {
  const out: JobArtifact[] = [];
  for (const step of steps) {
    if (step.status !== "completed" || !step.resultJson) continue;
    try {
      const parsed = JSON.parse(step.resultJson) as { artifacts?: unknown };
      if (!Array.isArray(parsed.artifacts)) continue;
      for (const item of parsed.artifacts) {
        if (isArtifact(item)) out.push(item);
      }
    } catch {
      /* ignore corrupt step json */
    }
  }
  return out;
}
