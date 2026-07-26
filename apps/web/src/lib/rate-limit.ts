/**
 * Simple in-memory sliding-window rate limiter (per process).
 * Suitable for local / single-instance deploys only.
 *
 * Do NOT trust X-Forwarded-For / X-Real-IP as client identity — those are
 * spoofable without a trusted reverse proxy. Keys are local + Bearer token.
 */

type Bucket = { timestamps: number[] };

const buckets = new Map<string, Bucket>();

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSec: number };

export function rateLimit(
  key: string,
  opts: { limit: number; windowMs: number },
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - opts.windowMs;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    buckets.set(key, bucket);
  }
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);
  if (bucket.timestamps.length >= opts.limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + opts.windowMs - now) / 1000),
    );
    return { ok: false, retryAfterSec };
  }
  bucket.timestamps.push(now);
  return { ok: true };
}

/** Per-token (or anonymous-local) bucket key — not IP-spoofable. */
export function clientKey(req: Request): string {
  const header = req.headers.get("authorization");
  const match = header ? /^Bearer\s+(.+)$/i.exec(header.trim()) : null;
  const token = match?.[1]?.trim();
  if (token && token.length > 0) {
    // Prefix only — enough to separate tokens without logging the full secret.
    return `tok:${token.slice(0, 12)}`;
  }
  return "local";
}

export const DEFAULT_MUTATION_LIMIT = {
  limit: 20,
  windowMs: 60_000,
} as const;
