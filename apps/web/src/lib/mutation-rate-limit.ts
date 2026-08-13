import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import {
  clientKey,
  DEFAULT_MUTATION_LIMIT,
  rateLimit,
  type RateLimitResult,
} from "@/lib/rate-limit";

/** Shared 429 helper for mutating /api routes. Prefer `userId` after requirePrincipal. */
export function enforceMutationRateLimit(
  req: Request,
  bucket: string,
  userId?: string,
  opts: { limit: number; windowMs: number } = DEFAULT_MUTATION_LIMIT,
): NextResponse | null {
  const who = userId ? `user:${userId}` : clientKey(req);
  const rl = rateLimit(`${bucket}:${who}`, opts);
  return rateLimitResponse(rl);
}

export function rateLimitResponse(rl: RateLimitResult): NextResponse | null {
  if (rl.ok) return null;
  return jsonError("rate limit exceeded", 429, {
    headers: { "Retry-After": String(rl.retryAfterSec) },
  });
}
