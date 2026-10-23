import type { PipelineStepKey } from "@video-studio/core";
import type { StepHandler } from "./steps/types";

/**
 * Unknown pipeline keys must fail the job — never complete as skipped.
 */
export function resolveStepHandler(
  key: PipelineStepKey | string,
  handlers: Partial<Record<string, StepHandler>>,
): StepHandler {
  const handler = handlers[key];
  if (!handler) {
    throw new Error(
      `Pipeline step «${key}» is not implemented on this worker`,
    );
  }
  return handler;
}
