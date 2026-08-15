/** Job status poll intervals (ms). Soft-DB backs off to cut Postgres reads. */

export const JOB_POLL_BASE_MS = 1200;

const SOFT_STEPS_MS = [1200, 2000, 3000, 5000] as const;

/**
 * @param attempt 0-based count of completed polls in this run
 * @param softDb when true, escalate interval up to 5s
 */
export function nextJobPollMs(attempt: number, softDb: boolean): number {
  if (!softDb) return JOB_POLL_BASE_MS;
  const i = Math.max(0, Math.min(SOFT_STEPS_MS.length - 1, Math.floor(attempt)));
  return SOFT_STEPS_MS[i]!;
}

export const AUTOSAVE_DEBOUNCE_MS = 800;
export const AUTOSAVE_DEBOUNCE_SOFT_MS = 2500;

export function autosaveDebounceMs(softDb: boolean): number {
  return softDb ? AUTOSAVE_DEBOUNCE_SOFT_MS : AUTOSAVE_DEBOUNCE_MS;
}

export const STATUSBAR_POLL_MS = 30_000;
export const STATUSBAR_POLL_SOFT_MS = 60_000;

export function statusBarPollMs(softDb: boolean): number {
  return softDb ? STATUSBAR_POLL_SOFT_MS : STATUSBAR_POLL_MS;
}

export const ME_CACHE_TTL_MS = 60_000;
export const ME_CACHE_TTL_SOFT_MS = 120_000;

export function meCacheTtlMs(softDb: boolean): number {
  return softDb ? ME_CACHE_TTL_SOFT_MS : ME_CACHE_TTL_MS;
}
