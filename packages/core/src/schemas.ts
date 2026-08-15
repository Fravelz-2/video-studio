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

const clipFilterIdSchema = z.enum([
  "none",
  "grayscale",
  "sepia",
  "blur",
  "contrastBoost",
  "brightness",
  "saturate",
  "hue",
  "invert",
  "vignette",
  "glow",
  "grain",
  "sharpen",
  "duotone",
  "hatch",
]);

export const effectSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("speed"),
    rate: boundedNumber(0.05, 16),
    enabled: z.boolean().optional(),
    stackId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal("opacity"),
    value: boundedNumber(0, 1),
    enabled: z.boolean().optional(),
    stackId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal("gain"),
    db: boundedNumber(-60, 24),
    enabled: z.boolean().optional(),
    stackId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal("filter"),
    id: clipFilterIdSchema,
    amount: boundedNumber(0, 64).optional(),
    softness: boundedNumber(0, 1).optional(),
    enabled: z.boolean().optional(),
    stackId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal("zoom"),
    keyframes: z
      .array(
        z.object({
          t: boundedNumber(0, 86_400),
          scale: boundedNumber(0.05, 16),
          x: boundedNumber(-2, 2),
          y: boundedNumber(-2, 2),
        }),
      )
      .max(500),
    enabled: z.boolean().optional(),
    stackId: z.string().max(64).optional(),
  }),
]);

export const clipTransitionSchema = z.object({
  type: z.enum(["fade", "crossfade", "wipe", "slide", "zoom"]),
  durationSec: boundedNumber(0, 30),
  direction: z.enum(["left", "right", "up", "down", "in", "out"]).optional(),
});

export const clipMaskSchema = z
  .object({
    kind: z.enum(["rect", "ellipse", "roundRect", "polygon"]),
    x: boundedNumber(0, 1),
    y: boundedNumber(0, 1),
    w: boundedNumber(0, 1),
    h: boundedNumber(0, 1),
    feather: boundedNumber(0, 1),
    invert: z.boolean(),
    cornerRadius: boundedNumber(0, 0.5).optional(),
    points: z
      .array(
        z.object({
          x: boundedNumber(0, 1),
          y: boundedNumber(0, 1),
          id: z.string().min(1).max(64).optional(),
        }),
      )
      .max(64)
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.kind === "polygon") {
      const n = val.points?.length ?? 0;
      if (n < 3) {
        ctx.addIssue({
          code: "custom",
          message: "polygon mask requires at least 3 points",
          path: ["points"],
        });
      }
    }
  });

const clipSchema = z
  .object({
    id: z.string().min(1),
    assetId: z.string().min(1),
    start: z.number().finite(),
    duration: z.number().finite(),
    in: z.number().finite(),
    out: z.number().finite(),
    effects: z.array(effectSchema).max(50).optional(),
    transitionOut: clipTransitionSchema.optional(),
    mask: clipMaskSchema.optional(),
  })
  .passthrough();

const trackSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    clips: z.array(clipSchema).max(2000).optional(),
  })
  .passthrough();

const timelineShapeSchema = z
  .object({
    tracks: z.array(trackSchema).max(64).optional(),
  })
  .passthrough();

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
        return;
      }
      if (val !== null && typeof val === "object") {
        const shape = timelineShapeSchema.safeParse(val);
        if (!shape.success) {
          ctx.addIssue({
            code: "custom",
            message: "timeline clips/effects/mask/transition invalid",
          });
        }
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
