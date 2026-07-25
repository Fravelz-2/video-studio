import { z } from "zod";

export const createJobBodySchema = z.object({
  projectId: z.string().min(1),
  presetId: z.string().optional(),
  steps: z
    .array(
      z.object({
        key: z.string(),
        options: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .optional(),
  exportProfile: z.string().optional(),
  type: z.enum(["pipeline", "export", "probe", "transcribe"]).default("pipeline"),
  /** Prompt-to-video brief (feature B). */
  prompt: z.string().max(4000).optional(),
  /** Override bed-music enable without rewriting whole preset. */
  bedMusicEnabled: z.boolean().optional(),
});

export const resumeJobBodySchema = z.object({
  selectedHighlights: z
    .array(
      z.object({
        start: z.number(),
        end: z.number(),
        score: z.number().optional(),
        reason: z.string().optional(),
      }),
    )
    .min(1),
});

export const retryJobBodySchema = z.object({
  mode: z.enum(["step", "pipeline"]).default("pipeline"),
  stepId: z.string().optional(),
});

export const patchProjectBodySchema = z.object({
  name: z.string().optional(),
  timeline: z.unknown().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  fps: z.number().optional(),
});
