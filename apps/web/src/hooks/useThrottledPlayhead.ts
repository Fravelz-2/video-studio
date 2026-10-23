"use client";

import { useProjectStore } from "@/stores/project-store";

/**
 * Playhead for inspector/panels: live while scrubbing/paused,
 * quantized while playing so React updates at ~`hz` instead of every tick.
 * Do not use in the preview compositor (needs full-rate playhead).
 */
export function useThrottledPlayhead(hz = 10): number {
  return useProjectStore((s) => {
    if (!s.playing) return s.playhead;
    const step = 1 / Math.max(1, hz);
    return Math.round(s.playhead / step) * step;
  });
}
