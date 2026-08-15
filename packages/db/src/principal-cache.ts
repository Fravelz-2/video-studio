/** In-process principal cache — avoids upsert WRITE on every authenticated API call. */

export const PRINCIPAL_CACHE_TTL_MS = 60_000;

export type PrincipalRow = {
  id: string;
  email: string;
  displayName: string;
  plan: string;
};

type CacheEntry = PrincipalRow & { at: number };

const cache = new Map<string, CacheEntry>();

export function clearPrincipalCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}

export function peekPrincipalCache(
  userId: string,
  now = Date.now(),
  ttlMs = PRINCIPAL_CACHE_TTL_MS,
): PrincipalRow | null {
  const hit = cache.get(userId);
  if (!hit) return null;
  if (now - hit.at >= ttlMs) {
    cache.delete(userId);
    return null;
  }
  return {
    id: hit.id,
    email: hit.email,
    displayName: hit.displayName,
    plan: hit.plan,
  };
}

/** True when cached row still matches the auth identity (skip DB). */
export function principalCacheMatches(
  cached: PrincipalRow,
  opts: { email: string; displayName: string },
): boolean {
  if (cached.email !== opts.email) return false;
  // Empty incoming displayName means "don't require a name update".
  if (opts.displayName && cached.displayName !== opts.displayName) return false;
  return true;
}

export function putPrincipalCache(row: PrincipalRow, now = Date.now()): void {
  cache.set(row.id, { ...row, at: now });
}
