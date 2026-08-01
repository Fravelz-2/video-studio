import { z } from "zod";

export const pipelineStepKeySchema = z.enum([
  "probe",
  "silence-cut",
  "transcribe",
  "burn-captions",
  "auto-zoom",
  "fit-vertical",
  "bed-music",
  "thumbnail",
  "copywriting",
  "noise-reduce",
  "highlight-detect",
  "clip-batch",
  "script",
  "tts",
  "visuals",
  "assemble",
  "export",
  "timeline-preview",
]);

const boundedNumber = (min: number, max: number) =>
  z.number().finite().min(min).max(max);

const exportProfileSchema = z.enum([
  "youtube-1080",
  "shorts-1080",
  "square-1080",
  "proxy-540",
]);

/** Min spoken span (seconds) accepted by the review gate / clip-batch. */
export const MIN_HIGHLIGHT_DURATION_SEC = 0.4;

const highlightRangeSchema = z
  .object({
    start: boundedNumber(0, 36_000),
    end: boundedNumber(0, 36_000),
    score: boundedNumber(0, 1).optional(),
    reason: z.string().max(500).optional(),
  })
  .superRefine((h, ctx) => {
    if (!(h.end > h.start + MIN_HIGHLIGHT_DURATION_SEC)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `each highlight needs end > start + ${MIN_HIGHLIGHT_DURATION_SEC}s`,
        path: ["end"],
      });
    }
  });

/**
 * Bounded step options — rejects absurd ranges that can DoS the worker.
 * Unknown keys are stripped via catchall reject (strict object).
 */
export const stepOptionsSchema = z
  .object({
    thresholdDb: boundedNumber(-120, 0).optional(),
    minSilenceMs: boundedNumber(0, 60_000).optional(),
    padMs: boundedNumber(0, 10_000).optional(),
    language: z.string().min(2).max(16).optional(),
    burn: z.boolean().optional(),
    enabled: z.boolean().optional(),
    strength: z.enum(["light", "medium", "heavy"]).optional(),
    aspect: z.enum(["9:16", "16:9", "1:1"]).optional(),
    platform: z.string().min(1).max(64).optional(),
    profile: exportProfileSchema.or(z.string().min(1).max(64)).optional(),
    maxHighlights: boundedNumber(1, 100).optional(),
    awaitReview: z.boolean().optional(),
    prompt: z.string().max(4000).optional(),
    selectedHighlights: z.array(highlightRangeSchema).max(100).optional(),
  })
  .strict();

export const createJobBodySchema = z.object({
  projectId: z.string().min(1),
  presetId: z.string().optional(),
  steps: z
    .array(
      z.object({
        key: pipelineStepKeySchema,
        options: stepOptionsSchema.optional(),
      }),
    )
    .max(50)
    .optional(),
  exportProfile: z.string().max(64).optional(),
  type: z
    .enum(["pipeline", "export", "probe", "transcribe", "preview"])
    .default("pipeline"),
  /** Prompt-to-video brief (feature B). */
  prompt: z.string().max(4000).optional(),
  /** Override bed-music enable without rewriting whole preset. */
  bedMusicEnabled: z.boolean().optional(),
  /** Override transcribe language (es | en | auto). */
  transcribeLanguage: z.enum(["es", "en", "auto"]).optional(),
  /** Target asset for preview/probe jobs (defaults to first project asset). */
  assetId: z.string().min(1).optional(),
});

export const resumeJobBodySchema = z.object({
  selectedHighlights: z.array(highlightRangeSchema).min(1).max(100),
});

export const retryJobBodySchema = z.object({
  mode: z.enum(["step", "pipeline"]).default("pipeline"),
  stepId: z.string().optional(),
});

const MAX_TIMELINE_JSON_BYTES = 5_000_000;

export const patchProjectBodySchema = z.object({
  name: z.string().optional(),
  timeline: z
    .unknown()
    .optional()
    .superRefine((val, ctx) => {
      if (val === undefined) return;
      let size = 0;
      try {
        size = JSON.stringify(val).length;
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "timeline is not JSON-serializable",
        });
        return;
      }
      if (size > MAX_TIMELINE_JSON_BYTES) {
        ctx.addIssue({
          code: "custom",
          message: `timeline exceeds ${MAX_TIMELINE_JSON_BYTES} bytes`,
        });
      }
    }),
  width: z.number().optional(),
  height: z.number().optional(),
  fps: z.number().optional(),
});

export const templateVariableValuesSchema = z.object({
  url: z.string().optional(),
  texto: z.string().optional(),
  logo: z.string().optional(),
  video: z.string().optional(),
  color: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
    .optional(),
});

const templateBindingTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("canvasTextContent"),
    elementId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("canvasTextColor"),
    elementId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("canvasSvgColor"),
    elementId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("lookBackgroundColor"),
  }),
  z.object({
    kind: z.literal("clipAssetId"),
    trackId: z.string().min(1),
    clipId: z.string().min(1),
  }),
]);

export const templateBindingSchema = z.object({
  variableKey: z.enum(["url", "texto", "logo", "color", "video"]),
  target: templateBindingTargetSchema,
});

export const createTemplateBodySchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1).max(200).optional(),
  bindings: z.array(templateBindingSchema).max(200).optional(),
  /** Cover frame time (seconds) — YouTube Shorts–style poster. */
  posterAtSec: z.number().finite().min(0).max(86_400).optional(),
});

export const fromTemplateBodySchema = z.object({
  templateId: z.string().min(1),
  name: z.string().min(1).max(200).optional(),
  values: templateVariableValuesSchema.optional(),
});

export const applyVariablesBodySchema = z.object({
  values: templateVariableValuesSchema,
});
