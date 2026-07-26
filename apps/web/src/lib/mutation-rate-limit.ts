import { NextResponse } from "next/server";
import {
  clientKey,
  DEFAULT_MUTATION_LIMIT,
  rateLimit,
} from "@/lib/rate-limit";

/** Shared 429 helper for mutating /api routes. */
export function enforceMutationRateLimit(
  req: Request,
  bucket: string,
): NextResponse | null {
  const rl = rateLimit(`${bucket}:${clientKey(req)}`, DEFAULT_MUTATION_LIMIT);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "rate limit exceeded" },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSec) },
      },
    );
  }
  return null;
}
