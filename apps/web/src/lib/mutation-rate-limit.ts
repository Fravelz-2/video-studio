import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import {
  clientKey,
  DEFAULT_MUTATION_LIMIT,
  rateLimit,
  type RateLimitResult,
} from "@/lib/rate-limit";

/** Shared 429 helper for mutating /api routes. */
export function enforceMutationRateLimit(
  req: Request,
  bucket: string,
  opts: { limit: number; windowMs: number } = DEFAULT_MUTATION_LIMIT,
): NextResponse | null {
  const rl = rateLimit(`${bucket}:${clientKey(req)}`, opts);
  return rateLimitResponse(rl);
}

export function rateLimitResponse(rl: RateLimitResult): NextResponse | null {
  if (rl.ok) return null;
  return jsonError("rate limit exceeded", 429, {
    headers: { "Retry-After": String(rl.retryAfterSec) },
  });
}
