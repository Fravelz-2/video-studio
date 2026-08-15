/**
 * Detect whether DATABASE_URL points at a non-loopback host
 * (Supabase / cloud Postgres). Used for cloud-parity banners and
 * worker dual-claim guards.
 */
export function isRemoteDatabaseUrl(
  raw: string | null | undefined = process.env.DATABASE_URL,
): boolean {
  const u = String(raw ?? "").trim().toLowerCase();
  if (!u) return false;
  // Explicit cloud markers
  if (u.includes("supabase.com") || u.includes("pooler.supabase")) return true;
  // Loopback → local
  if (
    /@(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/.test(u) ||
    /@127\.0\.0\.1/.test(u) ||
    /@localhost/.test(u)
  ) {
    return false;
  }
  // Any other host with @user:pass@host pattern
  if (/@[a-z0-9._-]+([:/]|$)/.test(u)) return true;
  return false;
}

/** True when this process is wired like production (R2 media + remote DB). */
export function isCloudParityEnv(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const media = (env.MEDIA_BACKEND ?? "local").trim().toLowerCase() === "r2";
  return media && isRemoteDatabaseUrl(env.DATABASE_URL);
}

/**
 * Soft-DB reduces Postgres chatter (longer autosave, job poll backoff, etc.).
 * On by default for cloud parity; `SOFT_DB=0` forces off, `SOFT_DB=1` forces on.
 */
export function isSoftDbEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = String(env.SOFT_DB ?? "").trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "off") return false;
  if (raw === "1" || raw === "true" || raw === "on") return true;
  return isCloudParityEnv(env);
}
