/** Polling policy for timeline filmstrip/waveform generation. */
export const TIMELINE_PREVIEW_POLL_MS = 2500;
/** ~60s budget if generation is still pending (rare with inline POST). */
export const TIMELINE_PREVIEW_MAX_POLLS = 24;

export type TimelinePreviewPollDecision =
  | { type: "ready" }
  | { type: "enqueue" }
  | { type: "pending" }
  | { type: "give_up" };

export function decideTimelinePreviewPoll(input: {
  status: string | undefined;
  enqueueStarted: boolean;
  /** 1-based count of completed poll responses for this mount. */
  attempt: number;
  maxAttempts: number;
}): TimelinePreviewPollDecision {
  if (input.status === "ready") return { type: "ready" };
  if (input.attempt >= input.maxAttempts) return { type: "give_up" };
  // Generate via POST when artifacts are missing (or first pending without enqueue).
  if (
    !input.enqueueStarted &&
    (input.status === "missing" || input.status === "pending")
  ) {
    return { type: "enqueue" };
  }
  return { type: "pending" };
}
