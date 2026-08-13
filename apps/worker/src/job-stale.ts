/** True when a running job has exceeded the stale window. Null startedAt is not stale. */
export function isJobStale(
  startedAt: Date | null | undefined,
  nowMs: number,
  staleMs: number,
): boolean {
  if (!startedAt) return false;
  return nowMs - startedAt.getTime() >= staleMs;
}
