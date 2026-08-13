import type { PipelineStepKey, Project } from "@video-studio/core";

export interface StepResult {
  project: Project;
  workingPath?: string;
  artifacts?: Array<{
    kind: "video" | "audio" | "srt" | "image" | "json";
    path: string;
    label: string;
  }>;
  result?: Record<string, unknown>;
}

export interface StepCtx {
  jobId: string;
  ownerId: string;
  key: PipelineStepKey;
  options: Record<string, unknown>;
  project: Project;
  sourcePath: string;
  workingPath: string;
  workDir: string;
  outDir: string;
  assetId: string;
  exportProfile?: string;
  updateProgress: (n: number) => Promise<void>;
  log: (line: string) => Promise<void>;
}

export type StepHandler = (ctx: StepCtx) => Promise<StepResult>;
