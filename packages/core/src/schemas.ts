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
});

export const patchProjectBodySchema = z.object({
  name: z.string().optional(),
  timeline: z.unknown().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  fps: z.number().optional(),
});
